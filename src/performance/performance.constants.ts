import { daysBetween, isIsoDate } from '../common/utils/date.util';

export const MIN_PERIOD_DAYS = 7;
export const MAX_PERIOD_DAYS = 366;

export const TARGET_THRESHOLD = 100;
export const CRITICAL_THRESHOLD = 80;

export const HIGH_CONSISTENCY_LIMIT = 10;
export const MODERATE_CONSISTENCY_LIMIT = 20;
export const MIN_CONSISTENCY_DAYS = 3;

export const MIN_TREND_DAYS = 5;
export const MIN_TREND_CHANGE = 3;
export const MIN_TREND_R2 = 0.1;
export const MOVING_AVERAGE_WINDOW = 3;
export const MAX_CRITICAL_ITEMS = 10;

export type VariationFilter = 'all' | 'none' | number;
export type EfficiencyStatus =
  'on-target' | 'near-target' | 'critical' | 'no-data';
export type ConsistencyLevel = 'high' | 'moderate' | 'low' | 'insufficient';
export type TrendDirection = 'rising' | 'stable' | 'falling' | 'insufficient';

export interface PerformanceFilter {
  operatorId: number;
  productId: number;
  stepTemplateId: number;
  variation: VariationFilter;
  start: string;
  end: string;
}

export interface PerformanceOption {
  operatorId: number;
  operator: string;
  operatorActive: boolean;
  productId: number;
  product: string;
  stepTemplateId: number;
  stepTemplate: string;
  variationId: number | null;
  variation: string | null;
  firstDate: string;
  lastDate: string;
  days: number;
}

export interface PerformanceRecord {
  date: string;
  timeSlot: string;
  target: number;
  produced: number;
}

export interface ResolvedFilter {
  operatorId: number;
  operator: string;
  productId: number;
  product: string;
  stepTemplateId: number;
  stepTemplate: string;
  variation: VariationFilter;
  variationLabel: string;
  start: string;
  end: string;
  periodDays: number;
}

export interface HourCell {
  timeSlot: string;
  recorded: boolean;
  target: number | null;
  produced: number | null;
  balance: number | null;
  efficiency: number | null;
}

export interface PerformanceDay {
  date: string;
  weekday: number;
  recorded: boolean;
  target: number;
  produced: number;
  balance: number;
  efficiency: number | null;
  status: EfficiencyStatus;
  hours: HourCell[];
}

export interface PerformanceSlot {
  timeSlot: string;
  recordedDays: number;
  target: number;
  produced: number;
  balance: number;
  efficiency: number | null;
  averageTarget: number | null;
  averageProduced: number | null;
  daysBelowTarget: number;
  zeroDays: number;
  status: EfficiencyStatus;
}

export interface ConsistencySummary {
  level: ConsistencyLevel;
  standardDeviation: number | null;
  coefficientOfVariation: number | null;
  consideredDays: number;
}

export interface DayHighlight {
  date: string;
  efficiency: number;
}

export interface SlotHighlight {
  timeSlot: string;
  efficiency: number;
}

export interface OverallSummary {
  totalProduced: number;
  totalTarget: number;
  balance: number;
  overallEfficiency: number | null;
  status: EfficiencyStatus;
  averageDailyEfficiency: number | null;
  daysOnTarget: number;
  daysWithEfficiency: number;
  percentDaysOnTarget: number | null;
  periodDays: number;
  workdaysInPeriod: number;
  recordedDays: number;
  workdaysWithoutRecords: number;
  recordedSlots: number;
  hourlyTarget: {
    average: number | null;
    min: number | null;
    max: number | null;
  };
  bestDay: DayHighlight | null;
  worstDay: DayHighlight | null;
  bestSlot: SlotHighlight | null;
  worstSlot: SlotHighlight | null;
  consistency: ConsistencySummary;
}

export interface CriticalDay {
  date: string;
  weekday: number;
  target: number;
  produced: number;
  deficit: number;
  efficiency: number;
  deviation: number;
}

export interface CriticalSlot {
  timeSlot: string;
  recordedDays: number;
  daysBelowTarget: number;
  target: number;
  produced: number;
  deficit: number;
  efficiency: number;
  deviation: number;
}

export interface CriticalOccurrence {
  date: string;
  weekday: number;
  timeSlot: string;
  target: number;
  produced: number;
  deficit: number;
  efficiency: number;
  deviation: number;
}

export interface CriticalItems {
  threshold: number;
  days: CriticalDay[];
  totalDays: number;
  slots: CriticalSlot[];
  occurrences: CriticalOccurrence[];
  totalOccurrences: number;
}

export interface WeeklyPoint {
  start: string;
  end: string;
  recordedDays: number;
  target: number;
  produced: number;
  efficiency: number | null;
}

export interface WeekdayPoint {
  weekday: number;
  recordedDays: number;
  target: number;
  produced: number;
  efficiency: number | null;
}

export interface Trend {
  movingAverage: (number | null)[];
  line: (number | null)[];
  direction: TrendDirection;
  slopePerDay: number | null;
  periodChange: number | null;
  r2: number | null;
  weekly: WeeklyPoint[];
  byWeekday: WeekdayPoint[];
}

export interface PerformanceAnalysis {
  filter: ResolvedFilter;
  overall: OverallSummary;
  days: PerformanceDay[];
  slots: PerformanceSlot[];
  critical: CriticalItems;
  trend: Trend;
}

export function efficiencyStatus(efficiency: number | null): EfficiencyStatus {
  if (efficiency === null) return 'no-data';
  if (efficiency >= TARGET_THRESHOLD) return 'on-target';
  if (efficiency >= CRITICAL_THRESHOLD) return 'near-target';
  return 'critical';
}

export function validatePeriod(start: unknown, end: unknown): string | null {
  if (!isIsoDate(start) || !isIsoDate(end))
    return 'Informe a data inicial e a data final.';
  if (start > end) return 'A data inicial não pode ser depois da data final.';

  const days = daysBetween(start, end) + 1;
  if (days < MIN_PERIOD_DAYS) {
    return `O período deve ter pelo menos ${MIN_PERIOD_DAYS} dias (1 semana). Selecionado: ${days} ${days === 1 ? 'dia' : 'dias'}.`;
  }
  if (days > MAX_PERIOD_DAYS) {
    return `O período pode ter no máximo ${MAX_PERIOD_DAYS} dias. Selecionado: ${days} dias.`;
  }
  return null;
}
