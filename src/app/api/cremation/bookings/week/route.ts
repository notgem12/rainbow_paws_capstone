import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { verifySecureAuth } from '@/lib/secureAuth';

export async function GET(request: NextRequest) {
  try {
    const user = await verifySecureAuth(request);
    if (!user || user.accountType !== 'business') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const url = new URL(request.url);
    const providerId = url.searchParams.get('providerId');
    const startDate = url.searchParams.get('startDate');
    const endDate = url.searchParams.get('endDate');

    if (!providerId) {
      return NextResponse.json({ error: 'Provider ID is required' }, { status: 400 });
    }

    if (!startDate || !endDate) {
      return NextResponse.json({ error: 'Start date and end date are required' }, { status: 400 });
    }

    // Verify ownership
    const ownershipCheck = await query(
      'SELECT provider_id FROM service_providers WHERE provider_id = ? AND user_id = ?',
      [providerId, user.userId]
    ) as any[];

    if (!ownershipCheck || ownershipCheck.length === 0) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Get booking counts per local date for the week (fix timezone drift)
    // We group by the local date in Asia/Manila (+08:00) to avoid UTC shifting to the previous day
    const bookings = await query(
      `SELECT 
        DATE(CONVERT_TZ(booking_date, '+00:00', '+08:00')) AS date,
        COUNT(*) AS count
      FROM bookings
      WHERE provider_id = ?
        AND DATE(CONVERT_TZ(booking_date, '+00:00', '+08:00')) BETWEEN ? AND ?
        AND status IN ('pending', 'confirmed', 'in_progress')
      GROUP BY DATE(CONVERT_TZ(booking_date, '+00:00', '+08:00'))
      ORDER BY DATE(CONVERT_TZ(booking_date, '+00:00', '+08:00'))`,
      [providerId, startDate, endDate]
    ) as any[];

    // Convert to a map for easy lookup (stable YYYY-MM-DD keys without TZ issues)
    const bookingCounts: Record<string, number> = {};
    bookings.forEach((booking: any) => {
      let dateStr: string;
      if (typeof booking.date === 'string') {
        dateStr = booking.date;
      } else {
        // Use local date to avoid timezone shift issues
        const date = new Date(booking.date);
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        dateStr = `${year}-${month}-${day}`;
      }
      bookingCounts[dateStr] = parseInt(booking.count) || 0;
    });

    // Also fetch cancelled booking counts for the range
    const cancelled = await query(
      `SELECT 
        DATE(CONVERT_TZ(booking_date, '+00:00', '+08:00')) AS date,
        COUNT(*) AS count
      FROM bookings
      WHERE provider_id = ?
        AND DATE(CONVERT_TZ(booking_date, '+00:00', '+08:00')) BETWEEN ? AND ?
        AND status = 'cancelled'
      GROUP BY DATE(CONVERT_TZ(booking_date, '+00:00', '+08:00'))
      ORDER BY DATE(CONVERT_TZ(booking_date, '+00:00', '+08:00'))`,
      [providerId, startDate, endDate]
    ) as any[];

    const cancelledCounts: Record<string, number> = {};
    cancelled.forEach((row: any) => {
      let dateStr: string;
      if (typeof row.date === 'string') {
        dateStr = row.date;
      } else {
        // Use local date to avoid timezone shift issues
        const date = new Date(row.date);
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        dateStr = `${year}-${month}-${day}`;
      }
      cancelledCounts[dateStr] = parseInt(row.count) || 0;
    });

    return NextResponse.json({
      success: true,
      bookingCounts,
      cancelledCounts,
      totalBookings: bookings.reduce((sum: number, b: any) => sum + (parseInt(b.count) || 0), 0)
    });

  } catch (error) {
    console.error('Error fetching weekly bookings:', error);
    return NextResponse.json(
      { error: 'Failed to fetch weekly bookings' },
      { status: 500 }
    );
  }
}

