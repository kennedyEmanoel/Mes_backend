import {
  addDays,
  dateRange,
  dateToIso,
  dayOfWeek,
  daysBetween,
  isIsoDate,
  isoToDate,
  isoWeekday,
  localToday,
  startOfWeek,
} from './date.util';

describe('date.util', () => {
  it('só aceita datas reais do calendário', () => {
    expect(isIsoDate('2026-10-05')).toBe(true);
    expect(isIsoDate('2024-02-29')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('05/10/2026')).toBe(false);
    expect(isIsoDate('')).toBe(false);
    expect(isIsoDate(null)).toBe(false);
    expect(isIsoDate(20261005)).toBe(false);
  });

  it('soma dias atravessando mês, ano e fevereiro bissexto', () => {
    expect(addDays('2026-10-30', 3)).toBe('2026-11-02');
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-10-05', -5)).toBe('2026-09-30');
  });

  it('conta dias entre datas (pode ser negativo)', () => {
    expect(daysBetween('2026-10-05', '2026-10-05')).toBe(0);
    expect(daysBetween('2026-10-05', '2026-10-11')).toBe(6);
    expect(daysBetween('2026-02-28', '2026-03-01')).toBe(1);
    expect(daysBetween('2026-10-11', '2026-10-05')).toBe(-6);
  });

  it('acha o dia da semana e a segunda-feira da semana', () => {
    expect(dayOfWeek('2026-10-05')).toBe(1);
    expect(dayOfWeek('2026-10-10')).toBe(6);
    expect(dayOfWeek('2026-10-11')).toBe(0);
    expect(startOfWeek('2026-10-05')).toBe('2026-10-05');
    expect(startOfWeek('2026-10-11')).toBe('2026-10-05');
    expect(startOfWeek('2026-10-12')).toBe('2026-10-12');
    expect(startOfWeek('2026-10-01')).toBe('2026-09-28');
  });

  it('lista o intervalo inclusive nas duas pontas', () => {
    expect(dateRange('2026-10-30', '2026-11-02')).toEqual([
      '2026-10-30',
      '2026-10-31',
      '2026-11-01',
      '2026-11-02',
    ]);
    expect(dateRange('2026-10-05', '2026-10-05')).toEqual(['2026-10-05']);
  });

  it('usa o calendário local para "hoje", mesmo à noite', () => {
    expect(localToday(new Date(2026, 9, 12, 23, 30))).toBe('2026-10-12');
    expect(localToday(new Date(2026, 0, 1, 0, 5))).toBe('2026-01-01');
  });

  it('dia da semana ISO (time_slots): 1 = segunda, 7 = domingo', () => {
    expect(isoWeekday('2026-10-05')).toBe(1);
    expect(isoWeekday('2026-10-09')).toBe(5);
    expect(isoWeekday('2026-10-11')).toBe(7);
  });

  it('converte para Date à meia-noite UTC (@db.Date) e volta sem mudar de dia', () => {
    expect(isoToDate('2026-10-05').toISOString()).toBe(
      '2026-10-05T00:00:00.000Z',
    );
    expect(dateToIso(isoToDate('2026-12-31'))).toBe('2026-12-31');
    expect(() => isoToDate('2026-02-30')).toThrow('Data inválida');
  });
});
