import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { verifySecureAuth } from '@/lib/secureAuth';

export async function GET(request: NextRequest) {
  try {
    // Enforce authentication and scope to the authenticated business provider
    const user = await verifySecureAuth(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (user.accountType !== 'business') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const providerRow = await query(
      'SELECT provider_id as id FROM service_providers WHERE user_id = ? LIMIT 1',
      [user.userId]
    ) as any[];
    if (!providerRow || providerRow.length === 0) {
      return NextResponse.json({ error: 'Provider not found for user' }, { status: 404 });
    }
    const providerId = providerRow[0].id;

    // Get query parameters
    const url = new URL(request.url);
    const period = url.searchParams.get('period') || 'all';

    // Build the SQL date range condition based on the period
    let dateCondition = '';
    const queryParams: any[] = [providerId];

    if (period === 'last7days') {
      dateCondition = 'AND sb.booking_date >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)';
    } else if (period === 'last30days') {
      dateCondition = 'AND sb.booking_date >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)';
    } else if (period === 'last90days') {
      dateCondition = 'AND sb.booking_date >= DATE_SUB(CURDATE(), INTERVAL 90 DAY)';
    } else if (period === 'last6months') {
      dateCondition = 'AND sb.booking_date >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH)';
    } else if (period === 'thisyear') {
      dateCondition = 'AND YEAR(sb.booking_date) = YEAR(CURDATE())';
    }

    // Check if the bookings table exists
    let useServiceBookings = true;
    try {
      await query('SELECT 1 FROM bookings LIMIT 1');
    } catch {
      useServiceBookings = false;
    }

    // If bookings table doesn't exist, try to use bookings table as fallback
    if (!useServiceBookings) {
      try {
        await query('SELECT 1 FROM bookings LIMIT 1');
        
        // Use bookings table instead
        const bookingsQuery = `
          SELECT b.id, b.status, b.created_at as booking_date, 
                 COALESCE(b.total_price, b.total_amount, b.amount, 0) as price,
                 0 as delivery_fee, b.pet_name, b.pet_type,
                 u.first_name, u.last_name,
                 'Cremation Service' as package_name
          FROM bookings b
          JOIN users u ON b.user_id = u.user_id
          WHERE b.provider_id = ?
          ${dateCondition.replace('sb.booking_date', 'b.created_at')}
          ORDER BY b.created_at DESC
        `;

        const bookingsResult = await query(bookingsQuery, queryParams) as any[];

        // Calculate stats for bookings table
        const totalBookings = bookingsResult.length;
        const completedBookings = bookingsResult.filter(b => b.status === 'completed').length;
        const cancelledBookings = bookingsResult.filter(b => b.status === 'cancelled').length;
        const totalRevenue = bookingsResult
          .filter(b => b.status === 'completed')
          .reduce((sum, b) => sum + parseFloat(b.total_price || b.price || 0), 0);

        const formattedBookings = bookingsResult.map((booking: any) => ({
          id: booking.id,
          petName: booking.pet_name || 'Unknown',
          petType: booking.pet_type || 'Unknown',
          owner: `${booking.first_name || ''} ${booking.last_name || ''}`.trim() || 'Unknown',
          package: booking.package_name || 'Cremation Service',
          status: booking.status,
          createdAt: formatDate(booking.booking_date),
          scheduledDate: 'Not scheduled',
          amount: parseFloat(booking.price || 0),
          price: parseFloat(booking.price || 0),
          paymentMethod: 'Not specified'
        }));

        return NextResponse.json({
          bookings: formattedBookings,
          stats: {
            totalBookings,
            completedBookings,
            cancelledBookings,
            totalRevenue,
            averageRevenue: completedBookings > 0 ? totalRevenue / completedBookings : 0
          }
        });

      } catch {
        // No booking tables found, return empty data
        return NextResponse.json({
          bookings: [],
          stats: {
            totalBookings: 0,
            completedBookings: 0,
            cancelledBookings: 0,
            totalRevenue: 0,
            averageRevenue: 0
          }
        });
      }
    }

    // Query to get bookings - include ALL statuses, not just completed or cancelled
    const bookingsQuery = `
      SELECT sb.id, sb.status, sb.booking_date, sb.total_price as price,
             sb.delivery_fee, sb.pet_name, sb.pet_type, sb.pet_weight,
             sb.payment_method,
             u.first_name, u.last_name,
             p.name as package_name, p.price as base_price, p.pricing_mode, 
             p.size_pricing, p.overage_fee_per_kg
      FROM bookings sb
      JOIN users u ON sb.user_id = u.user_id
      LEFT JOIN service_packages p ON sb.package_id = p.package_id
      WHERE sb.provider_id = ?
      ${dateCondition}
      ORDER BY sb.booking_date DESC
    `;

    const bookingsResult = await query(bookingsQuery, queryParams) as any[];

    // Get stats
    const totalBookingsQuery = `
      SELECT COUNT(*) as count FROM bookings sb
      WHERE sb.provider_id = ? ${dateCondition}
    `;

    const completedBookingsQuery = `
      SELECT COUNT(*) as count FROM bookings sb
      WHERE sb.provider_id = ? AND sb.status = 'completed' ${dateCondition}
    `;

    const cancelledBookingsQuery = `
      SELECT COUNT(*) as count FROM bookings sb
      WHERE sb.provider_id = ? AND sb.status = 'cancelled' ${dateCondition}
    `;

    const totalRevenueQuery = `
      SELECT COALESCE(SUM(sb.total_price), 0) as total FROM bookings sb
      WHERE sb.provider_id = ? AND sb.status = 'completed' ${dateCondition}
    `;

    const [totalBookingsResult, completedBookingsResult, cancelledBookingsResult, totalRevenueResult] = await Promise.all([
      query(totalBookingsQuery, queryParams) as Promise<any[]>,
      query(completedBookingsQuery, queryParams) as Promise<any[]>,
      query(cancelledBookingsQuery, queryParams) as Promise<any[]>,
      query(totalRevenueQuery, queryParams) as Promise<any[]>
    ]);

    const totalBookings = totalBookingsResult[0].count || 0;
    const completedBookings = completedBookingsResult[0].count || 0;
    const cancelledBookings = cancelledBookingsResult[0].count || 0;
    const totalRevenue = parseFloat(totalRevenueResult[0].total) || 0;
    const averageRevenue = completedBookings > 0 ? totalRevenue / completedBookings : 0;

    // Helper function to calculate pricing based on weight and package pricing mode
    const calculateBookingPrice = (booking: any) => {
      const basePrice = parseFloat(booking.base_price || 0);
      const pricingMode = booking.pricing_mode;
      const petWeight = parseFloat(booking.pet_weight || 0);
      
      // For fixed pricing, return the base price
      if (pricingMode !== 'by_size') {
        return basePrice;
      }
      
      // For weight-based pricing, calculate based on weight tiers
      if (pricingMode === 'by_size' && petWeight > 0) {
        try {
          const sizePricing = booking.size_pricing ? JSON.parse(booking.size_pricing) : [];
          const overageFeePerKg = parseFloat(booking.overage_fee_per_kg || 0);
          
          if (Array.isArray(sizePricing) && sizePricing.length > 0) {
            // Sort tiers by weight range minimum
            const sortedTiers = [...sizePricing].sort((a: any, b: any) => Number(a.weightRangeMin) - Number(b.weightRangeMin));
            
            // Find the applicable tier
            const eligibleTiers = sortedTiers.filter((tier: any) => petWeight >= Number(tier.weightRangeMin));
            
            if (eligibleTiers.length > 0) {
              // Get the last eligible tier with a price > 0, or the last eligible tier
              const lastPaidTier = [...eligibleTiers].reverse().find((tier: any) => Number(tier.price) > 0);
              const chosenTier = lastPaidTier || eligibleTiers[eligibleTiers.length - 1];
              
              let basePrice = Number(chosenTier.price) || 0;
              
              // If chosen tier has price 0, try to find a previous paid tier for overage calculation
              if (basePrice === 0) {
                const prevPaidTier = [...eligibleTiers].reverse().find((tier: any) => Number(tier.price) > 0);
                if (prevPaidTier) {
                  basePrice = Number(prevPaidTier.price) || 0;
                  const prevMax = prevPaidTier.weightRangeMax == null ? Infinity : Number(prevPaidTier.weightRangeMax);
                  if (petWeight > prevMax && isFinite(prevMax) && overageFeePerKg > 0) {
                    basePrice += (petWeight - prevMax) * overageFeePerKg;
                  }
                }
              } else {
                // Normal overage calculation
                const tierMax = chosenTier.weightRangeMax == null ? Infinity : Number(chosenTier.weightRangeMax);
                if (petWeight > tierMax && isFinite(tierMax) && overageFeePerKg > 0) {
                  basePrice += (petWeight - tierMax) * overageFeePerKg;
                }
              }
              
              return basePrice;
            }
          }
        } catch (error) {
          console.error('Error parsing size pricing:', error);
        }
      }
      
      // Fallback to base price
      return basePrice;
    };

    // Format the booking data for response
    const formattedBookings = bookingsResult.map((booking: any) => {
      const calculatedPrice = calculateBookingPrice(booking);
      const deliveryFee = parseFloat(booking.delivery_fee || 0);
      // Prefer stored total_price when present; otherwise compute
      const storedTotal = parseFloat(booking.price || 0);
      const totalPrice = storedTotal > 0 ? storedTotal : (calculatedPrice + deliveryFee);

      return {
        id: booking.id,
        petName: booking.pet_name || 'Unknown',
        petType: booking.pet_type || 'Unknown',
        owner: `${booking.first_name || ''} ${booking.last_name || ''}`.trim() || 'Unknown',
        package: booking.package_name || 'Unknown Package',
        status: booking.status,
        date: formatDate(booking.booking_date),
        createdAt: formatDate(booking.booking_date),
        amount: totalPrice,
        price: totalPrice,
        petWeight: parseFloat(booking.pet_weight || 0),
        basePrice: parseFloat(booking.base_price || 0),
        pricingMode: booking.pricing_mode,
        deliveryFee: deliveryFee,
        paymentMethod: booking.payment_method || null
      };
    });


    return NextResponse.json({
      bookings: formattedBookings,
      stats: {
        totalBookings,
        completedBookings,
        cancelledBookings,
        totalRevenue,
        averageRevenue
      }
    });

  } catch (error) {
    return NextResponse.json({
      error: 'Failed to fetch booking history',
      message: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 });
  }
}

function formatDate(dateString: string): string {
  if (!dateString) return 'Not scheduled';

  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}
