;
import { NextRequest, NextResponse } from 'next/server';
import { verifySecureAuth } from '@/lib/secureAuth';
import { query } from '@/lib/db';
import { RateLimiter, createRateLimitHeaders, createStandardErrorResponse, createStandardSuccessResponse } from '@/utils/rateLimitUtils';
import { createNotification } from '@/utils/notificationService';

// GET endpoint to fetch notifications_unified for the authenticated user
export async function GET(request: NextRequest) {
  try {
    // Use secure authentication for consistency
    const user = await verifySecureAuth(request);
    if (!user) {
      return NextResponse.json(
        createStandardErrorResponse('Unauthorized', 401, {
          notifications_unified: [],
          unreadCount: 0
        }),
        {
          status: 401,
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache'
          }
        }
      );
    }

    // Allow all authenticated users to access notifications_unified
    if (!user.userId) {
      return NextResponse.json(
        createStandardErrorResponse('Invalid user', 401, {
          notifications_unified: [],
          unreadCount: 0
        }),
        {
          status: 401,
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache'
          }
        }
      );
    }

    // Implement proper server-side rate limiting
    const rateLimitResult = await RateLimiter.checkNotificationFetchLimit(user.userId);
    const rateLimitHeaders = createRateLimitHeaders(rateLimitResult);

    if (!rateLimitResult.allowed) {
      return NextResponse.json(
        createStandardErrorResponse(
          'Rate limit exceeded for notification fetching',
          429,
          {
            notifications_unified: [],
            unreadCount: 0
          }
        ),
        {
          status: 429,
          headers: {
            ...rateLimitHeaders,
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache'
          }
        }
      );
    }

    // Get query parameters
    const { searchParams } = new URL(request.url);
    const limit = Math.min(parseInt(searchParams.get('limit') || '10'), 50); // Cap at 50
    const offset = Math.max(parseInt(searchParams.get('offset') || '0'), 0);
    const unreadOnly = searchParams.get('unread_only') === 'true';

    // Ensure the notifications_unified table exists
    // Table creation handled by migrations

    try {
      // Build the query based on parameters
      let notificationsQuery = `
        SELECT IFNULL(notification_id, id) as id, title, message, type, status, created_at
        FROM notifications_unified
        WHERE user_id = ?
      `;

      const queryParams: any[] = [user.userId];

      if (unreadOnly) {
        notificationsQuery += ' AND status = 0';
      }

      notificationsQuery += ` ORDER BY created_at DESC LIMIT ${Number(limit)} OFFSET ${Number(offset)}`;
      // Execute the query
      const notifications_unified = await query(notificationsQuery, queryParams) as any[];

      // Get the total count of notifications_unified for pagination
      const countQuery = `
        SELECT COUNT(*) as total
        FROM notifications_unified
        WHERE user_id = ?
        ${unreadOnly ? 'AND status = 0' : ''}
      `;

      const countResult = await query(countQuery, [user.userId]) as any[];
      const total = countResult[0].total;

      // Get the count of unread notifications_unified
      const unreadCountResult = await query(
        'SELECT COUNT(*) as unread FROM notifications_unified WHERE user_id = ? AND status = 0',
        [user.userId]
      ) as any[];
      const unreadCount = unreadCountResult[0].unread;

      return NextResponse.json(
        createStandardSuccessResponse({
          notifications_unified,
          pagination: {
            total,
            limit,
            offset,
            hasMore: offset + limit < total
          },
          unreadCount
        }),
        {
          headers: {
            ...rateLimitHeaders,
            'Cache-Control': 'private, max-age=30', // 30 second cache for notifications_unified
            'Pragma': 'no-cache'
          }
        }
      );
    } catch (dbError) {
      // Return proper error instead of empty results
      console.error('Database error in notifications_unified fetch:', dbError);
      return NextResponse.json(
        createStandardErrorResponse('Database query failed', 500, {
          notifications_unified: [],
          pagination: { total: 0, limit, offset, hasMore: false },
          unreadCount: 0,
          details: dbError instanceof Error ? dbError.message : 'Unknown database error'
        }),
        {
          status: 500,
          headers: {
            ...rateLimitHeaders,
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache'
          }
        }
      );
    }
  } catch (error) {
    // Always return a standardized error response
    console.error('Unexpected error in notifications_unified fetch:', error);
    return NextResponse.json(
      createStandardErrorResponse('Failed to fetch notifications_unified', 500, {
        notifications_unified: [],
        unreadCount: 0,
        details: error instanceof Error ? error.message : 'Unknown error'
      }),
      {
        status: 500,
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache'
        }
      }
    );
  }
}

// POST endpoint to create a new notification
export async function POST(request: NextRequest) {
  try {
    // Get user ID from auth token for rate limiting (optional for POST)
    const user = await verifySecureAuth(request);
    let userId: string | null = null;

    if (user) {
      userId = user.userId;
    }

    const body = await request.json();
    const { userId: targetUserId, title, message, type = 'info', link = null, shouldSendEmail = false, emailSubject } = body;

    // Validate required fields
    if (!targetUserId || !title || !message) {
      return NextResponse.json(
        createStandardErrorResponse('User ID, title, and message are required', 400),
        { status: 400 }
      );
    }

    // Apply rate limiting if we have a user context
    if (userId) {
      const rateLimitResult = await RateLimiter.checkNotificationCreateLimit(userId);
      const rateLimitHeaders = createRateLimitHeaders(rateLimitResult);

      if (!rateLimitResult.allowed) {
        return NextResponse.json(
          createStandardErrorResponse(rateLimitResult.error || 'Rate limit exceeded', 429),
          {
            status: 429,
            headers: rateLimitHeaders
          }
        );
      }
    }

    // Use the notification service which supports email
    const notificationResult = await createNotification({
      userId: targetUserId,
      title,
      message,
      type,
      link,
      shouldSendEmail,
      emailSubject
    });

    if (!notificationResult.success) {
      return NextResponse.json(
        createStandardErrorResponse(notificationResult.error || 'Failed to create notification', 500),
        { status: 500 }
      );
    }

    return NextResponse.json(
      createStandardSuccessResponse({
        notificationId: notificationResult.notificationId
      }, 'Notification created successfully')
    );
  } catch (error) {
    console.error('Error creating notification:', error);
    return NextResponse.json(
      createStandardErrorResponse('Failed to create notification', 500, {
        details: error instanceof Error ? error.message : 'Unknown error'
      }),
      { status: 500 }
    );
  }
}

// ensureNotificationsTable removed - tables should be created via migrations in production

