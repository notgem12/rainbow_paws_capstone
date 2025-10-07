import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { createBookingNotification, type BookingNotificationType } from '@/utils/comprehensiveNotificationService';
import { cancelBookingWithRefund } from '@/services/bookingCancellationService';
import { triggerBookingStatusChange, triggerBookingCancelled } from '@/utils/calendarRefreshUtils';

// Pet date columns are not available in current database schema

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Pet date columns don't exist in current database schema
    const awaitedParams = await params;
    const bookingId = awaitedParams.id;

    if (!bookingId) {
      return NextResponse.json({ error: 'Booking ID is required' }, { status: 400 });
    }

    // Detect optional columns in bookings table for safe SELECT
    const columnsRows = await query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bookings'
       AND COLUMN_NAME IN ('pet_dob','pet_date_of_death')`
    ) as Array<{ COLUMN_NAME: string }>;
    const colSet = new Set((columnsRows || []).map(r => r.COLUMN_NAME));
    const petDobSelect = colSet.has('pet_dob') ? 'sb.pet_dob' : 'NULL as pet_dob';
    const petDodSelect = colSet.has('pet_date_of_death') ? 'sb.pet_date_of_death' : 'NULL as pet_date_of_death';

    // Build query with available columns
    const bookingQuery = `
      SELECT
        sb.id,
        sb.status,
        sb.booking_date,
        sb.booking_time,
        sb.special_requests as notes,
        sb.created_at,
        sb.total_price as stored_total_price,
        sb.payment_method,
        COALESCE(sb.payment_status, 'not_paid') as payment_status,
        sb.delivery_option,
        sb.delivery_address,
        sb.delivery_distance,
        sb.delivery_fee,
        sb.pet_name,
        sb.pet_type,
        sb.pet_weight,
        sb.cause_of_death,
        sb.pet_image_url,
        ${petDobSelect},
        ${petDodSelect},
        u.user_id,
        u.first_name,
        u.last_name,
        u.email,
        u.phone,
        sp.package_id,
        sp.name as service_name,
        sp.processing_time,
        sp.price as base_price,
        sp.pricing_mode,
        sp.size_pricing,
        sp.overage_fee_per_kg
      FROM bookings sb
      LEFT JOIN users u ON sb.user_id = u.user_id
      LEFT JOIN service_packages sp ON sb.package_id = sp.package_id
      WHERE sb.id = ?
      LIMIT 1
    `;

    const bookingResult = await query(bookingQuery, [bookingId]) as any[];

    if (!bookingResult || bookingResult.length === 0) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    const booking = bookingResult[0];

    // Compute total price if stored_total_price is missing or zero
    const computeCalculatedPrice = () => {
      const basePrice = parseFloat(booking.base_price || 0);
      const pricingMode = booking.pricing_mode as string | null;
      const petWeight = parseFloat(booking.pet_weight || 0);

      if (pricingMode !== 'by_size') {
        return basePrice;
      }

      if (pricingMode === 'by_size' && petWeight > 0) {
        try {
          const sizePricing = booking.size_pricing ? JSON.parse(booking.size_pricing) : [];
          const overageFeePerKg = parseFloat(booking.overage_fee_per_kg || 0);

          if (Array.isArray(sizePricing) && sizePricing.length > 0) {
            const sortedTiers = [...sizePricing].sort((a: any, b: any) => Number(a.weightRangeMin) - Number(b.weightRangeMin));
            const eligibleTiers = sortedTiers.filter((tier: any) => petWeight >= Number(tier.weightRangeMin));
            if (eligibleTiers.length > 0) {
              const lastPaidTier = [...eligibleTiers].reverse().find((tier: any) => Number(tier.price) > 0);
              const chosenTier = lastPaidTier || eligibleTiers[eligibleTiers.length - 1];
              let tierBase = Number(chosenTier.price) || 0;
              if (tierBase === 0) {
                const prevPaidTier = [...eligibleTiers].reverse().find((tier: any) => Number(tier.price) > 0);
                if (prevPaidTier) {
                  tierBase = Number(prevPaidTier.price) || 0;
                  const prevMax = prevPaidTier.weightRangeMax == null ? Infinity : Number(prevPaidTier.weightRangeMax);
                  if (petWeight > prevMax && isFinite(prevMax) && overageFeePerKg > 0) {
                    tierBase += (petWeight - prevMax) * overageFeePerKg;
                  }
                }
              } else {
                const tierMax = chosenTier.weightRangeMax == null ? Infinity : Number(chosenTier.weightRangeMax);
                if (petWeight > tierMax && isFinite(tierMax) && overageFeePerKg > 0) {
                  tierBase += (petWeight - tierMax) * overageFeePerKg;
                }
              }
              return tierBase;
            }
          }
        } catch {
          // fall through to base price
        }
      }
      return basePrice;
    };

    const deliveryFee = parseFloat(booking.delivery_fee || 0);
    const storedTotal = parseFloat(booking.stored_total_price || 0);
    const calculated = computeCalculatedPrice();
    // Prefer the stored total (what was actually charged). If missing, fall back to calculated + delivery
    const totalPrice = storedTotal > 0 ? storedTotal : (calculated + deliveryFee);

    // Fallback: if pet_dob / pet_date_of_death are missing on bookings table,
    // try to infer them from the user's pets table using name match first, then creation time proximity
    let fallbackPetDob: string | null = null;
    let fallbackPetDod: string | null = null;
    try {
      if (!booking.pet_dob || !booking.pet_date_of_death) {
        // Ensure pets table exists and has date columns gracefully
        const petsTableCheck = await query(
          "SELECT COUNT(*) as count FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'pets'"
        ) as any[];
        if (petsTableCheck && petsTableCheck[0].count > 0) {
          // Check if date columns exist
          const petColRows = await query(
            `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pets'
             AND COLUMN_NAME IN ('date_of_birth','date_of_death','name','updated_at','created_at')`
          ) as Array<{ COLUMN_NAME: string }>;
          const petCols = new Set((petColRows || []).map(r => r.COLUMN_NAME));
          const selectDob = petCols.has('date_of_birth') ? 'p.date_of_birth' : 'NULL as date_of_birth';
          const selectDod = petCols.has('date_of_death') ? 'p.date_of_death' : 'NULL as date_of_death';

          // 1) Try an exact case-insensitive name match for this user's pet
          if (booking.pet_name && petCols.has('name')) {
            try {
              const nameMatch = await query(
                `SELECT ${selectDob}, ${selectDod}
                 FROM pets p
                 WHERE p.user_id = ? AND LOWER(p.name) = LOWER(?)
                 ORDER BY ${petCols.has('updated_at') ? 'p.updated_at DESC' : 'p.created_at DESC'}
                 LIMIT 1`,
                [booking.user_id, booking.pet_name]
              ) as any[];
              if (Array.isArray(nameMatch) && nameMatch.length > 0) {
                fallbackPetDob = nameMatch[0]?.date_of_birth || fallbackPetDob;
                fallbackPetDod = nameMatch[0]?.date_of_death || fallbackPetDod;
              }
            } catch {}
          }

          // 2) If still missing, fall back to proximity by created_at
          if (!fallbackPetDob || !fallbackPetDod) {
            const pets = await query(
              `SELECT p.pet_id, p.user_id, ${selectDob}, ${selectDod}, p.created_at
               FROM pets p
               WHERE p.user_id = ?
               ORDER BY p.created_at DESC
               LIMIT 5`,
              [booking.user_id]
            ) as any[];

            if (Array.isArray(pets) && pets.length > 0) {
              // Prefer the latest pet created at or before booking.created_at (+5s tolerance)
              const bookingCreated = new Date(booking.created_at).getTime();
              const match = pets.find((pet: any) => {
                const petCreated = new Date(pet.created_at).getTime();
                return petCreated <= bookingCreated + 5000;
              }) || pets[0];

              fallbackPetDob = fallbackPetDob || match?.date_of_birth || null;
              fallbackPetDod = fallbackPetDod || match?.date_of_death || null;
            }
          }
        }
      }
    } catch {
      // Silent fallback - we just won't populate if anything fails
    }

    // Format the response
    const formattedBooking = {
      id: booking.id,
      pet_name: booking.pet_name || 'Unknown Pet',
      pet_type: booking.pet_type || 'Unknown',
      cause_of_death: booking.cause_of_death || 'Not specified',
      pet_image_url: booking.pet_image_url,
      pet_dob: booking.pet_dob || fallbackPetDob || null,
      pet_date_of_death: booking.pet_date_of_death || fallbackPetDod || null,
      first_name: booking.first_name || 'Unknown',
      last_name: booking.last_name || 'User',
      email: booking.email || 'not.provided@example.com',
      phone: booking.phone || 'Not provided',
      service_name: booking.service_name || 'Unknown Service',
      status: booking.status || 'pending',
      booking_date: booking.booking_date,
      booking_time: booking.booking_time,
      notes: booking.notes || 'No special notes',
      price: totalPrice,
      payment_method: booking.payment_method || 'cash',
      payment_status: booking.payment_status || 'not_paid',
      delivery_option: booking.delivery_option || 'pickup',
      delivery_distance: booking.delivery_distance || 0,
      delivery_fee: deliveryFee,
      created_at: booking.created_at,
      processing_time: booking.processing_time || 'Not specified'
    };

    return NextResponse.json(formattedBooking);

  } catch (error) {
    console.error('Error fetching booking details:', error);
    return NextResponse.json({
      error: 'Failed to fetch booking details',
      details: error instanceof Error ? error.message : String(error)
    }, { status: 500 });
  }
}

// Status update endpoint for the booking
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const awaitedParams = await params;
    const bookingId = awaitedParams.id;

    const requestBody = await request.json();
    const { status } = requestBody;

    if (!bookingId) {
      return NextResponse.json({ error: 'Booking ID is required' }, { status: 400 });
    }

    if (!status || !['pending', 'confirmed', 'in_progress', 'completed', 'cancelled'].includes(status)) {
      return NextResponse.json({ error: 'Valid status is required' }, { status: 400 });
    }

    // Update booking status in bookings table
    const updateQuery = `UPDATE bookings SET status = ? WHERE id = ?`;
    const result = await query(updateQuery, [status, bookingId]) as any;

    if (result.affectedRows > 0) {
      // Get booking details for calendar refresh trigger
      const bookingDetails = await query(
        'SELECT provider_id, booking_date, booking_time, status FROM bookings WHERE id = ?',
        [bookingId]
      ) as any[];

      if (bookingDetails.length > 0) {
        const booking = bookingDetails[0];
        const providerId = booking.provider_id;
        const oldStatus = booking.status; // This might be the old status, but we'll use it as context

        // Trigger calendar refresh event
        triggerBookingStatusChange(parseInt(bookingId), providerId, status, oldStatus);

        // When a booking is completed, remove the occupied time slot
        if (status === 'completed') {
          try {
            // Compute local date string (YYYY-MM-DD) safely
            let dateStr = '';
            const bd = booking.booking_date;
            if (typeof bd === 'string') {
              if (bd.includes('T')) {
                const d = new Date(bd);
                const y = d.getFullYear();
                const m = String(d.getMonth() + 1).padStart(2, '0');
                const day = String(d.getDate()).padStart(2, '0');
                dateStr = `${y}-${m}-${day}`;
              } else {
                dateStr = bd.split(' ')[0];
              }
            } else if (bd instanceof Date) {
              const y = bd.getFullYear();
              const m = String(bd.getMonth() + 1).padStart(2, '0');
              const day = String(bd.getDate()).padStart(2, '0');
              dateStr = `${y}-${m}-${day}`;
            }

            const timeStr = booking.booking_time ? String(booking.booking_time).substring(0, 5) : null; // HH:MM

            if (dateStr && timeStr) {
              // Delete the slot entirely so it no longer appears as available
              await query(
                `DELETE FROM availability_time_slots 
                 WHERE provider_id = ? 
                   AND availability_date = ?
                   AND start_time = STR_TO_DATE(?, '%H:%i')
                   AND booking_id = ?
                 LIMIT 1`,
                [providerId, dateStr, timeStr, parseInt(bookingId)]
              );
            }
          } catch (clearErr) {
            console.warn('Failed to free slot on completion:', clearErr);
          }
        }

        // If booking was cancelled, trigger cancellation event
        if (status === 'cancelled') {
          triggerBookingCancelled(
            providerId, 
            parseInt(bookingId), 
            booking.booking_date, 
            booking.booking_time
          );
        }
      }

      // Send notification to customer about status update
      try {
        let notificationType: BookingNotificationType;
        let additionalData: Record<string, any> = {};

        switch (status) {
          case 'confirmed':
            notificationType = 'booking_confirmed';
            break;
          case 'in_progress':
            notificationType = 'booking_in_progress';
            break;
          case 'completed':
            notificationType = 'booking_completed';
            break;
          case 'cancelled':
            // Use the booking cancellation service for provider cancellations
            try {
              const clientIp = request.headers.get('x-forwarded-for') || 
                               request.headers.get('x-real-ip') || 
                               'unknown';

              const cancellationResult = await cancelBookingWithRefund({
                bookingId: parseInt(bookingId),
                reason: 'Service provider cancelled the booking',
                cancelledBy: 0, // System cancellation - could be improved to track actual provider
                cancelledByType: 'provider',
                notes: 'Cancellation initiated by cremation service provider',
                ipAddress: clientIp
              });

              notificationType = 'booking_cancelled';
              additionalData = {
                cancelledBy: 'provider',
                source: 'provider',
                reason: 'Service provider cancelled the booking',
                refund_initiated: cancellationResult.refundInitiated,
                refund_type: cancellationResult.refundType,
                refund_id: cancellationResult.refundId
              };
            } catch (cancellationError) {
              console.error('Error processing refund for provider cancellation:', cancellationError);
              // Fall back to basic cancellation notification
              notificationType = 'booking_cancelled';
              additionalData = {
                cancelledBy: 'provider',
                source: 'provider',
                reason: 'Service provider cancelled the booking'
              };
            }
            break;
          default:
            notificationType = 'booking_pending';
        }

        // Send comprehensive notification (in-app + email)
        await createBookingNotification(parseInt(bookingId), notificationType, additionalData);

      } catch (notificationError) {
        console.error('Error sending notification for booking status update:', notificationError);
        // Don't fail the status update if notification fails
      }

      return NextResponse.json({
        success: true,
        message: 'Booking status updated successfully',
        status: status
      });
    } else {
      return NextResponse.json({ error: 'Booking not found or no changes made' }, { status: 404 });
    }

  } catch (error) {
    console.error('Error updating booking status:', error);
    return NextResponse.json({
      error: 'Failed to update booking status',
      details: error instanceof Error ? error.message : String(error)
    }, { status: 500 });
  }
}
