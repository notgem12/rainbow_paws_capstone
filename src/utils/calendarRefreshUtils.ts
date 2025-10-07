/**
 * Utility functions for triggering calendar refresh events across the application
 * This enables automatic calendar updates when data changes occur anywhere in the system
 */

export interface CalendarRefreshEvent {
  source: string;
  providerId?: number;
  action: 'booking_created' | 'booking_updated' | 'booking_cancelled' | 'availability_changed' | 'status_changed';
  data?: Record<string, any>;
}

/**
 * Triggers a calendar refresh event that will be picked up by calendar components
 */
export const triggerCalendarRefresh = (event: CalendarRefreshEvent) => {
  if (typeof window === 'undefined') return;

  // Dispatch custom event for immediate component updates
  window.dispatchEvent(new CustomEvent('calendar-data-updated', {
    detail: event
  }));

  // Set localStorage flag for cross-tab communication
  localStorage.setItem('calendar_refresh_' + Date.now(), JSON.stringify(event));

  // Clean up old localStorage entries (keep only last 5)
  const keys = Object.keys(localStorage).filter(key => key.startsWith('calendar_refresh_'));
  if (keys.length > 5) {
    keys.slice(0, -5).forEach(key => localStorage.removeItem(key));
  }
};

/**
 * Triggers a booking status change event
 */
export const triggerBookingStatusChange = (bookingId: number, providerId: number, newStatus: string, oldStatus?: string) => {
  triggerCalendarRefresh({
    source: 'booking-api',
    providerId,
    action: 'status_changed',
    data: {
      bookingId,
      newStatus,
      oldStatus,
      timestamp: new Date().toISOString()
    }
  });
};

/**
 * Triggers an availability change event
 */
export const triggerAvailabilityChange = (providerId: number, date: string, action: 'create' | 'update' | 'delete', timeSlotId?: string) => {
  triggerCalendarRefresh({
    source: 'availability-api',
    providerId,
    action: 'availability_changed',
    data: {
      date,
      timeSlotId,
      action,
      timestamp: new Date().toISOString()
    }
  });
};

/**
 * Triggers a booking creation event
 */
export const triggerBookingCreated = (providerId: number, bookingId: number, bookingDate: string, bookingTime: string) => {
  triggerCalendarRefresh({
    source: 'booking-api',
    providerId,
    action: 'booking_created',
    data: {
      bookingId,
      bookingDate,
      bookingTime,
      timestamp: new Date().toISOString()
    }
  });
};

/**
 * Triggers a booking cancellation event
 */
export const triggerBookingCancelled = (providerId: number, bookingId: number, bookingDate: string, bookingTime: string) => {
  triggerCalendarRefresh({
    source: 'booking-api',
    providerId,
    action: 'booking_cancelled',
    data: {
      bookingId,
      bookingDate,
      bookingTime,
      timestamp: new Date().toISOString()
    }
  });
};
