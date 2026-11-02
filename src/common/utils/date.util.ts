const DAY_MS = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function toUtcMs(iso: string): number | null {
  const match = ISO_DATE.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const date = new Date(ms);
  const exists =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
  return exists ? ms : null;
}

function utcMsOrThrow(iso: string): number {
  const ms = toUtcMs(iso);
  if (ms === null) throw new Error(`Data inválida: ${iso}`);
  return ms;
}

function fromUtcMs(ms: number): string {
  const date = new Date(ms);
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && toUtcMs(value) !== null;
}

export function daysBetween(start: string, end: string): number {
  return Math.round((utcMsOrThrow(end) - utcMsOrThrow(start)) / DAY_MS);
}

export function addDays(iso: string, days: number): string {
  return fromUtcMs(utcMsOrThrow(iso) + days * DAY_MS);
}

/** 0 = domingo ... 6 = sábado. */
export function dayOfWeek(iso: string): number {
  return new Date(utcMsOrThrow(iso)).getUTCDay();
}

export function startOfWeek(iso: string): string {
  return addDays(iso, -((dayOfWeek(iso) + 6) % 7));
}

export function dateRange(start: string, end: string): string[] {
  const total = daysBetween(start, end);
  return Array.from({ length: total + 1 }, (_, i) => addDays(start, i));
}

export function localToday(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** 1 = segunda … 7 = domingo (convenção de time_slots.weekdays). */
export function isoWeekday(iso: string): number {
  return dayOfWeek(iso) || 7;
}

/** 'AAAA-MM-DD' → Date à meia-noite UTC, o formato que o Prisma usa em colunas @db.Date. */
export function isoToDate(iso: string): Date {
  return new Date(utcMsOrThrow(iso));
}

export function dateToIso(date: Date): string {
  return fromUtcMs(date.getTime());
}
