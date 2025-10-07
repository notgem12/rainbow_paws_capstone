'use client';

import React from 'react';
import { CalendarDay } from './types';

interface MonthGridProps {
  days: CalendarDay[];
  selectedDate: Date | null;
  formatDateToString: (d: Date) => string;
  onDayClick: (d: Date) => void;
  compact?: boolean;
}

// Simple day status detection
function getDayStatus(day: CalendarDay) {
  if (day.type === 'empty') return 'empty';

  const isPastDay = day.date < new Date(new Date().setHours(0, 0, 0, 0));
  if (isPastDay) return 'past';

  const hasBookedSlots = day.timeSlots.some((slot) => slot.isBooked);
  const hasBookings = Boolean((day as any).hasBookings);
  if (hasBookedSlots || hasBookings) return 'booked';

  if (day.timeSlots.length > 0) return 'available';

  return 'none';
}

// Simple styling based on status
function getDayStyles(status: string, isSelected: boolean) {
  const baseStyles = "h-full w-full flex flex-col items-center justify-center rounded-md p-0.5 sm:p-1 transition-colors text-xs sm:text-sm";
  const selectedStyles = isSelected ? "ring-2 ring-[var(--primary-green)]" : "";
  
  switch (status) {
    case 'past':
      return `${baseStyles} bg-gray-100 text-gray-400 cursor-not-allowed ${selectedStyles}`;
    case 'booked':
      return `${baseStyles} bg-blue-100 hover:bg-blue-200 text-blue-800 border border-blue-300 ${selectedStyles}`;
    case 'available':
      return `${baseStyles} bg-green-100 hover:bg-green-200 text-green-800 border border-green-300 ${selectedStyles}`;
    default:
      return `${baseStyles} bg-gray-50 hover:bg-gray-100 text-gray-800 ${selectedStyles}`;
  }
}

function MonthGrid({ days, selectedDate, formatDateToString, onDayClick, compact = false }: MonthGridProps) {
  console.log(`🔍 MONTHGRID RENDERED with ${days.length} days`);
  
  return (
    <>
      <div className="grid grid-cols-7 gap-1 mb-2">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
          <div key={day} className="text-center text-xs sm:text-sm font-medium text-gray-600 py-2">
            {day}
          </div>
        ))}
      </div>

      <div className={`grid grid-cols-7 gap-0.5 sm:gap-1 ${compact ? 'max-h-[500px]' : ''}`}>
        {days.map((day, index) => {
          if (day.type === 'empty') {
            return <div key={index} className={compact ? "h-20 p-0.5" : "aspect-square p-0.5"}><div className="h-full"></div></div>;
          }

          const status = getDayStatus(day);
          const isSelected = selectedDate ? formatDateToString(day.date) === formatDateToString(selectedDate) : false;
          const isPastDay = status === 'past';

          // Debug logging for all days to see what data we're receiving
          if (day.date.getDate() === 3 || day.date.getDate() === 4) {
            console.log(`🔍 MonthGrid - Day ${day.date.getDate()}:`, {
              status,
              hasCancelled: (day as any).hasCancelled,
              dayData: day,
              dayKeys: Object.keys(day)
            });
          }

          return (
            <div key={index} className={compact ? "h-20 p-0.5" : "aspect-square p-0.5"}>
              <button
                type="button"
                onClick={() => !isPastDay && onDayClick(day.date)}
                disabled={isPastDay}
                className={getDayStyles(status, isSelected)}
              >
                <span className="text-xs sm:text-sm font-medium">{day.date.getDate()}</span>
                
                {/* Status indicators */}
                
                {status === 'available' && (
                  <div className="mt-0.5 px-1 py-0.5 bg-green-200 rounded-sm text-xs font-medium text-green-800">
                    <span className="hidden sm:inline">{day.timeSlots.length} slots</span>
                    <span className="sm:hidden">{day.timeSlots.length}</span>
                  </div>
                )}
                
                {status === 'booked' && (
                  <div className="mt-0.5 px-1 py-0.5 bg-blue-200 rounded-sm text-xs font-medium text-blue-800">
                    <span className="hidden sm:inline">
                      {day.bookedBookings && day.bookedBookings.length > 0 
                        ? day.bookedBookings[0].serviceName 
                        : 'Booked'}
                    </span>
                    <span className="sm:hidden">B</span>
                  </div>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}

export default React.memo(MonthGrid);


