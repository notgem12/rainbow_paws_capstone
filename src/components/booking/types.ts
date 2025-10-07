export type TimeSlot = {
  id: string;
  start: string;
  end: string;
  availableServices?: number[];
  isBooked?: boolean;
};

export type BookingDetail = {
  time: string;
  serviceName: string;
  petName: string;
};

export type DayAvailability = {
  date: string;
  isAvailable: boolean;
  timeSlots: TimeSlot[];
  bookedTimes?: string[];
  hasBookings?: boolean;
  bookedBookings?: BookingDetail[];
};

type EmptyCalendarCell = {
  type: 'empty';
};

type DayCalendarCell = {
  type: 'day';
  date: Date;
  isAvailable: boolean;
  timeSlots: TimeSlot[];
  hasBookings?: boolean;
  bookedBookings?: BookingDetail[];
};

export type CalendarDay = EmptyCalendarCell | DayCalendarCell;


