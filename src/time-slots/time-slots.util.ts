import { isoWeekday } from '../common/utils/date.util';

export function slotLabel(slot: { start: string; end: string }): string {
  return `${slot.start} - ${slot.end}`;
}

export function slotsForDate<T extends { weekdays: number[] }>(
  slots: T[],
  date: string,
): T[] {
  const weekday = isoWeekday(date);
  return slots.filter((slot) => slot.weekdays.includes(weekday));
}
