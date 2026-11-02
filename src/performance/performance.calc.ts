import {
  addDays,
  dateRange,
  dayOfWeek,
  daysBetween,
  startOfWeek,
} from '../common/utils/date.util';
import { efficiency } from '../common/utils/labels.util';
import {
  MOVING_AVERAGE_WINDOW,
  HIGH_CONSISTENCY_LIMIT,
  MODERATE_CONSISTENCY_LIMIT,
  CRITICAL_THRESHOLD,
  TARGET_THRESHOLD,
  MAX_CRITICAL_ITEMS,
  MIN_CONSISTENCY_DAYS,
  MIN_TREND_DAYS,
  MIN_TREND_R2,
  MIN_TREND_CHANGE,
  efficiencyStatus,
  type PerformanceAnalysis,
  type HourCell,
  type CriticalItems,
  type PerformanceDay,
  type TrendDirection,
  type PerformanceSlot,
  type WeekdayPoint,
  type WeeklyPoint,
  type PerformanceRecord,
  type ConsistencySummary,
  type OverallSummary,
  type Trend,
} from './performance.constants';

type DayCells = Map<string, { target: number; produced: number }>;
type CalculationResult = Omit<PerformanceAnalysis, 'filter'>;

const sum = (values: readonly number[]): number =>
  values.reduce((total, v) => total + v, 0);

const average = (values: readonly number[]): number | null =>
  values.length > 0 ? sum(values) / values.length : null;

function sampleStandardDeviation(values: readonly number[]): number | null {
  if (values.length < 2) return null;
  const m = sum(values) / values.length;
  return Math.sqrt(sum(values.map((v) => (v - m) ** 2)) / (values.length - 1));
}

function linearRegression(points: readonly { x: number; y: number }[]) {
  if (points.length < 2) return null;
  const mx = sum(points.map((p) => p.x)) / points.length;
  const my = sum(points.map((p) => p.y)) / points.length;
  const sxx = sum(points.map((p) => (p.x - mx) ** 2));
  const syy = sum(points.map((p) => (p.y - my) ** 2));
  const sxy = sum(points.map((p) => (p.x - mx) * (p.y - my)));
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  return {
    slope,
    intercept: my - slope * mx,
    r2: syy === 0 ? 0 : (sxy * sxy) / (sxx * syy),
  };
}

function groupByDay(
  records: readonly PerformanceRecord[],
): Map<string, DayCells> {
  const byDay = new Map<string, DayCells>();
  for (const r of records) {
    let cells = byDay.get(r.date);
    if (!cells) {
      cells = new Map();
      byDay.set(r.date, cells);
    }
    const current = cells.get(r.timeSlot);
    if (current) {
      current.target += r.target;
      current.produced += r.produced;
    } else {
      cells.set(r.timeSlot, { target: r.target, produced: r.produced });
    }
  }
  return byDay;
}

function listSlots(
  records: readonly PerformanceRecord[],
  defaultSlots: readonly string[],
): string[] {
  const standard: string[] = [...defaultSlots];
  const extras = new Set(
    records.map((r) => r.timeSlot).filter((s) => !standard.includes(s)),
  );
  return [...standard, ...extras].sort();
}

const missingCell = (timeSlot: string): HourCell => ({
  timeSlot,
  recorded: false,
  target: null,
  produced: null,
  balance: null,
  efficiency: null,
});

function buildDays(
  byDay: Map<string, DayCells>,
  slotLabels: readonly string[],
  start: string,
  end: string,
): PerformanceDay[] {
  const days: PerformanceDay[] = [];

  for (const date of dateRange(start, end)) {
    const cells = byDay.get(date);
    const weekday = dayOfWeek(date);
    const workday = weekday >= 1 && weekday <= 5;
    if (!cells && !workday) continue;

    const hours = slotLabels.map((timeSlot): HourCell => {
      const c = cells?.get(timeSlot);
      if (!c) return missingCell(timeSlot);
      return {
        timeSlot,
        recorded: true,
        target: c.target,
        produced: c.produced,
        balance: c.produced - c.target,
        efficiency: efficiency(c.produced, c.target),
      };
    });

    const recordedHours = hours.filter((h) => h.recorded);
    const target = sum(recordedHours.map((h) => h.target ?? 0));
    const produced = sum(recordedHours.map((h) => h.produced ?? 0));
    const recorded = recordedHours.length > 0;
    const eff = recorded ? efficiency(produced, target) : null;

    days.push({
      date,
      weekday,
      recorded,
      target,
      produced,
      balance: produced - target,
      efficiency: eff,
      status: efficiencyStatus(eff),
      hours,
    });
  }

  return days;
}

function buildSlots(
  days: readonly PerformanceDay[],
  slotLabels: readonly string[],
): PerformanceSlot[] {
  return slotLabels.map((timeSlot, i) => {
    const cells = days.map((d) => d.hours[i]).filter((h) => h.recorded);
    const target = sum(cells.map((h) => h.target ?? 0));
    const produced = sum(cells.map((h) => h.produced ?? 0));
    const eff = efficiency(produced, target);
    return {
      timeSlot,
      recordedDays: cells.length,
      target,
      produced,
      balance: produced - target,
      efficiency: eff,
      averageTarget: cells.length > 0 ? target / cells.length : null,
      averageProduced: cells.length > 0 ? produced / cells.length : null,
      daysBelowTarget: cells.filter((h) => (h.produced ?? 0) < (h.target ?? 0))
        .length,
      zeroDays: cells.filter((h) => h.produced === 0 && (h.target ?? 0) > 0)
        .length,
      status: efficiencyStatus(eff),
    };
  });
}

function buildConsistency(
  dailyEfficiencies: readonly number[],
): ConsistencySummary {
  const consideredDays = dailyEfficiencies.length;
  const insufficient: ConsistencySummary = {
    level: 'insufficient',
    standardDeviation: null,
    coefficientOfVariation: null,
    consideredDays,
  };
  if (consideredDays < MIN_CONSISTENCY_DAYS) return insufficient;

  const m = average(dailyEfficiencies);
  const standardDeviation = sampleStandardDeviation(dailyEfficiencies);
  if (m === null || m <= 0 || standardDeviation === null) return insufficient;

  const coefficientOfVariation = (standardDeviation / m) * 100;
  const level =
    coefficientOfVariation <= HIGH_CONSISTENCY_LIMIT
      ? 'high'
      : coefficientOfVariation <= MODERATE_CONSISTENCY_LIMIT
        ? 'moderate'
        : 'low';
  return { level, standardDeviation, coefficientOfVariation, consideredDays };
}

function buildSummary(
  days: readonly PerformanceDay[],
  slots: readonly PerformanceSlot[],
  start: string,
  end: string,
): OverallSummary {
  const totalTarget = sum(days.map((d) => d.target));
  const totalProduced = sum(days.map((d) => d.produced));
  const overallEfficiency = efficiency(totalProduced, totalTarget);

  const withEfficiency = days.filter((d) => d.efficiency !== null);
  const dailyEfficiencies = withEfficiency.map((d) => d.efficiency);
  const daysOnTarget = dailyEfficiencies.filter(
    (e) => e >= TARGET_THRESHOLD,
  ).length;

  const calendar = dateRange(start, end);
  const workdaysInPeriod = calendar.filter((d) => {
    const s = dayOfWeek(d);
    return s >= 1 && s <= 5;
  }).length;
  const recordedDays = days.filter((d) => d.recorded).length;

  const targets = days
    .flatMap((d) => d.hours)
    .filter((h) => h.recorded)
    .map((h) => h.target ?? 0);

  const sortedDays = [...withEfficiency].sort(
    (a, b) => a.efficiency - b.efficiency,
  );
  const worstDay = sortedDays[0];
  const bestDay = sortedDays[sortedDays.length - 1];

  const slotsWithData = slots.filter((h) => h.efficiency !== null);
  const sortedSlots = [...slotsWithData].sort(
    (a, b) => a.efficiency - b.efficiency,
  );
  const worstSlot = sortedSlots[0];
  const bestSlot = sortedSlots[sortedSlots.length - 1];

  return {
    totalProduced,
    totalTarget,
    balance: totalProduced - totalTarget,
    overallEfficiency,
    status: efficiencyStatus(overallEfficiency),
    averageDailyEfficiency: average(dailyEfficiencies),
    daysOnTarget,
    daysWithEfficiency: dailyEfficiencies.length,
    percentDaysOnTarget:
      dailyEfficiencies.length > 0
        ? (daysOnTarget / dailyEfficiencies.length) * 100
        : null,
    periodDays: calendar.length,
    workdaysInPeriod,
    recordedDays,
    workdaysWithoutRecords: days.filter((d) => !d.recorded).length,
    recordedSlots: targets.length,
    hourlyTarget: {
      average: average(targets),
      min: targets.length > 0 ? Math.min(...targets) : null,
      max: targets.length > 0 ? Math.max(...targets) : null,
    },
    bestDay: bestDay
      ? { date: bestDay.date, efficiency: bestDay.efficiency }
      : null,
    worstDay: worstDay
      ? { date: worstDay.date, efficiency: worstDay.efficiency }
      : null,
    bestSlot: bestSlot
      ? {
          timeSlot: bestSlot.timeSlot,
          efficiency: bestSlot.efficiency,
        }
      : null,
    worstSlot: worstSlot
      ? {
          timeSlot: worstSlot.timeSlot,
          efficiency: worstSlot.efficiency,
        }
      : null,
    consistency: buildConsistency(dailyEfficiencies),
  };
}

function buildCritical(
  days: readonly PerformanceDay[],
  slots: readonly PerformanceSlot[],
): CriticalItems {
  const worstFirst = (
    a: { deficit: number; efficiency: number },
    b: { deficit: number; efficiency: number },
  ) => b.deficit - a.deficit || a.efficiency - b.efficiency;

  const criticalDays = days
    .filter((d) => d.efficiency !== null && d.efficiency < CRITICAL_THRESHOLD)
    .map((d) => ({
      date: d.date,
      weekday: d.weekday,
      target: d.target,
      produced: d.produced,
      deficit: d.target - d.produced,
      efficiency: d.efficiency,
      deviation: d.efficiency - TARGET_THRESHOLD,
    }))
    .sort(worstFirst);

  const criticalSlots = slots
    .filter((h) => h.efficiency !== null && h.efficiency < CRITICAL_THRESHOLD)
    .map((h) => ({
      timeSlot: h.timeSlot,
      recordedDays: h.recordedDays,
      daysBelowTarget: h.daysBelowTarget,
      target: h.target,
      produced: h.produced,
      deficit: h.target - h.produced,
      efficiency: h.efficiency,
      deviation: h.efficiency - TARGET_THRESHOLD,
    }))
    .sort((a, b) => a.efficiency - b.efficiency);

  const occurrences = days
    .flatMap((d) =>
      d.hours
        .filter(
          (h) =>
            h.recorded &&
            h.efficiency !== null &&
            h.efficiency < CRITICAL_THRESHOLD,
        )
        .map((h) => ({
          date: d.date,
          weekday: d.weekday,
          timeSlot: h.timeSlot,
          target: h.target ?? 0,
          produced: h.produced ?? 0,
          deficit: (h.target ?? 0) - (h.produced ?? 0),
          efficiency: h.efficiency,
          deviation: h.efficiency - TARGET_THRESHOLD,
        })),
    )
    .sort(worstFirst);

  return {
    threshold: CRITICAL_THRESHOLD,
    days: criticalDays.slice(0, MAX_CRITICAL_ITEMS),
    totalDays: criticalDays.length,
    slots: criticalSlots,
    occurrences: occurrences.slice(0, MAX_CRITICAL_ITEMS),
    totalOccurrences: occurrences.length,
  };
}

function buildMovingAverage(
  days: readonly PerformanceDay[],
): (number | null)[] {
  const recent: number[] = [];
  return days.map((d) => {
    if (d.efficiency === null) return null;
    recent.push(d.efficiency);
    return average(recent.slice(-MOVING_AVERAGE_WINDOW));
  });
}

function buildWeeks(
  days: readonly PerformanceDay[],
  start: string,
  end: string,
): WeeklyPoint[] {
  const weeks: WeeklyPoint[] = [];
  for (
    let monday = startOfWeek(start);
    monday <= end;
    monday = addDays(monday, 7)
  ) {
    const sunday = addDays(monday, 6);
    const from = monday < start ? start : monday;
    const to = sunday > end ? end : sunday;
    const recorded = days.filter(
      (d) => d.recorded && d.date >= from && d.date <= to,
    );
    const target = sum(recorded.map((d) => d.target));
    const produced = sum(recorded.map((d) => d.produced));
    weeks.push({
      start: from,
      end: to,
      recordedDays: recorded.length,
      target,
      produced,
      efficiency: efficiency(produced, target),
    });
  }
  return weeks;
}

function buildWeekdays(days: readonly PerformanceDay[]): WeekdayPoint[] {
  const byWeekday = new Map<
    number,
    { days: number; target: number; produced: number }
  >();
  for (const s of [1, 2, 3, 4, 5])
    byWeekday.set(s, { days: 0, target: 0, produced: 0 });

  for (const d of days.filter((x) => x.recorded)) {
    const current = byWeekday.get(d.weekday) ?? {
      days: 0,
      target: 0,
      produced: 0,
    };
    current.days += 1;
    current.target += d.target;
    current.produced += d.produced;
    byWeekday.set(d.weekday, current);
  }

  return [...byWeekday.entries()]
    .sort(([a], [b]) => ((a + 6) % 7) - ((b + 6) % 7))
    .map(([weekday, v]) => ({
      weekday,
      recordedDays: v.days,
      target: v.target,
      produced: v.produced,
      efficiency: efficiency(v.produced, v.target),
    }));
}

function buildTrend(
  days: readonly PerformanceDay[],
  start: string,
  end: string,
): Trend {
  const points = days
    .filter((d) => d.efficiency !== null)
    .map((d) => ({
      x: daysBetween(start, d.date),
      y: d.efficiency,
    }));

  const model =
    points.length >= MIN_TREND_DAYS ? linearRegression(points) : null;

  let direction: TrendDirection = 'insufficient';
  let periodChange: number | null = null;
  if (model) {
    periodChange = model.slope * (points[points.length - 1].x - points[0].x);
    if (Math.abs(periodChange) < MIN_TREND_CHANGE || model.r2 < MIN_TREND_R2)
      direction = 'stable';
    else direction = periodChange > 0 ? 'rising' : 'falling';
  }

  return {
    movingAverage: buildMovingAverage(days),
    line: days.map((d) =>
      model ? model.intercept + model.slope * daysBetween(start, d.date) : null,
    ),
    direction,
    slopePerDay: model ? model.slope : null,
    periodChange,
    r2: model ? model.r2 : null,
    weekly: buildWeeks(days, start, end),
    byWeekday: buildWeekdays(days),
  };
}

/** `defaultSlots`: rótulos da grade (tabela time_slots); faixas fora dela que aparecem nos registros viram colunas extras. */
export function calculatePerformance(
  records: readonly PerformanceRecord[],
  start: string,
  end: string,
  defaultSlots: readonly string[],
): CalculationResult {
  const slotLabels = listSlots(records, defaultSlots);
  const days = buildDays(groupByDay(records), slotLabels, start, end);
  const slots = buildSlots(days, slotLabels);

  return {
    overall: buildSummary(days, slots, start, end),
    days,
    slots,
    critical: buildCritical(days, slots),
    trend: buildTrend(days, start, end),
  };
}
