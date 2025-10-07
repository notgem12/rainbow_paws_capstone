# Calendar Auto-Refresh Implementation

## Overview

The cremation dashboard calendar now automatically refreshes when data changes occur anywhere in the system, eliminating the need for manual refresh buttons.

## Problem Solved

Previously, the calendar required manual refresh because:
- Data changes in one component didn't notify other components
- API updates didn't trigger UI refreshes
- Users had to manually click refresh to see updated booking statuses and availability

## Solution Architecture

### 1. Event-Driven System

**Calendar Refresh Utils** (`src/utils/calendarRefreshUtils.ts`)
- Centralized utility functions for triggering calendar refresh events
- Cross-component communication via custom events
- Cross-tab communication via localStorage
- Event types: `booking_created`, `booking_updated`, `booking_cancelled`, `availability_changed`, `status_changed`

### 2. Component Auto-Refresh

**Dashboard Component** (`src/app/cremation/dashboard/page.tsx`)
- Listens for multiple event types:
  - `calendar-data-updated` - General calendar data changes
  - `booking-status-changed` - Booking status updates
  - `availability-changed` - Availability modifications
  - `storage` events - Cross-tab communication
  - `visibilitychange` - Tab focus refresh

**WeeklySchedule Component** (`src/components/booking/WeeklySchedule.tsx`)
- Triggers `calendar-data-updated` events when data is fetched
- Provides context about the data source and provider

**AvailabilityCalendar Component** (`src/components/booking/AvailabilityCalendar.tsx`)
- Triggers `availability-changed` events when:
  - Time slots are saved
  - Time slots are deleted
- Provides detailed context about the change

### 3. API Integration

**Booking APIs**
- `POST /api/cremation/bookings` - Triggers `booking_created` events
- `PUT /api/cremation/bookings/[id]` - Triggers `booking_updated` and `status_changed` events

**Availability APIs**
- `POST /api/cremation/availability` - Triggers `availability_changed` events
- `DELETE /api/cremation/availability/timeslot` - Triggers `availability_changed` events

## Event Flow

```
1. User Action (e.g., booking created, status changed, availability modified)
   ↓
2. API Endpoint Updates Database
   ↓
3. API Triggers Calendar Refresh Event
   ↓
4. Dashboard/Calendar Components Receive Event
   ↓
5. Components Automatically Refresh Data
   ↓
6. UI Updates Without Manual Intervention
```

## Benefits

### For Users
- **Real-time Updates**: Calendar automatically reflects changes
- **No Manual Refresh**: Eliminates need to click refresh buttons
- **Cross-tab Sync**: Changes in one tab update other tabs
- **Immediate Feedback**: See booking status changes instantly

### For Developers
- **Centralized Events**: Single source of truth for calendar refresh logic
- **Extensible**: Easy to add new event types and listeners
- **Non-blocking**: Event failures don't break core functionality
- **Debuggable**: Clear event flow and logging

## Technical Details

### Event Types

```typescript
interface CalendarRefreshEvent {
  source: string;
  providerId?: number;
  action: 'booking_created' | 'booking_updated' | 'booking_cancelled' | 'availability_changed' | 'status_changed';
  data?: Record<string, any>;
}
```

### Utility Functions

- `triggerCalendarRefresh(event)` - General calendar refresh
- `triggerBookingStatusChange()` - Booking status updates
- `triggerAvailabilityChange()` - Availability modifications
- `triggerBookingCreated()` - New booking creation
- `triggerBookingCancelled()` - Booking cancellations

### Error Handling

- Event triggering failures are logged but don't break core functionality
- Graceful fallbacks to existing manual refresh mechanisms
- Cross-tab communication failures are handled silently

## Migration Notes

### Existing Refresh Mechanisms
- Manual refresh buttons are still available as fallbacks
- Periodic refresh (60 seconds) continues to work
- Cache busting with timestamps remains in place

### Backward Compatibility
- All existing functionality preserved
- No breaking changes to existing APIs
- Progressive enhancement approach

## Future Enhancements

### Potential Improvements
1. **WebSocket Integration**: Real-time updates via WebSocket connections
2. **Push Notifications**: Browser push notifications for critical changes
3. **Optimistic Updates**: Immediate UI updates before server confirmation
4. **Conflict Resolution**: Handle simultaneous edits from multiple users
5. **Offline Support**: Queue events when offline, sync when online

### Performance Considerations
- Events are lightweight and don't impact performance
- localStorage cleanup prevents memory leaks
- Debounced event handling prevents excessive refreshes

## Testing

### Manual Testing Scenarios
1. Create a booking → Calendar should update automatically
2. Change booking status → Calendar should reflect new status
3. Modify availability → Calendar should show new time slots
4. Cancel a booking → Calendar should show cancellation
5. Switch tabs → Return should trigger refresh
6. Multiple tabs → Changes should sync across tabs

### Automated Testing
- Unit tests for utility functions
- Integration tests for event flow
- E2E tests for user scenarios

## Conclusion

The auto-refresh implementation provides a seamless user experience where the calendar automatically stays up-to-date with all system changes. This eliminates the need for manual refresh buttons while maintaining robust error handling and backward compatibility.
