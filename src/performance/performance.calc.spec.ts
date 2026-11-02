import { DEFAULT_TIME_SLOTS } from '../time-slots/default-time-slots';
import { slotLabel } from '../time-slots/time-slots.util';
import type { PerformanceRecord } from './performance.constants';
import { calculatePerformance } from './performance.calc';

const GRID = DEFAULT_TIME_SLOTS.map(([start, end]) =>
  slotLabel({ start, end }),
);
const WEEK = ['2026-10-05', '2026-10-11'] as const;

const calc = (records: PerformanceRecord[], start: string, end: string) =>
  calculatePerformance(records, start, end, GRID);

const r = (
  date: string,
  timeSlot: string,
  target: number,
  produced: number,
): PerformanceRecord => ({ date, timeSlot, target, produced });

const B1 = '07:12 - 08:00';
const B2 = '08:00 - 09:00';

const baseRecords = [
  r('2026-10-05', B1, 40, 38),
  r('2026-10-05', B2, 40, 42),
  r('2026-10-06', B1, 40, 20),
  r('2026-10-06', B2, 40, 0),
  r('2026-10-08', B1, 40, 40),
];

describe('calculatePerformance: visão geral', () => {
  const analysis = calc(baseRecords, ...WEEK);

  it('soma produzido e meta só dos registros existentes e calcula a eficiência global', () => {
    expect(analysis.overall.totalTarget).toBe(200);
    expect(analysis.overall.totalProduced).toBe(140);
    expect(analysis.overall.balance).toBe(-60);
    expect(analysis.overall.overallEfficiency).toBeCloseTo(70);
    expect(analysis.overall.status).toBe('critical');
  });

  it('separa a eficiência global (ponderada) da média simples dos dias', () => {
    expect(analysis.overall.averageDailyEfficiency).toBeCloseTo(75);
    expect(analysis.overall.daysWithEfficiency).toBe(3);
    expect(analysis.overall.daysOnTarget).toBe(2);
    expect(analysis.overall.percentDaysOnTarget).toBeCloseTo(66.67, 1);
  });

  it('informa a cobertura: dias úteis do período, com e sem registro', () => {
    expect(analysis.overall.periodDays).toBe(7);
    expect(analysis.overall.workdaysInPeriod).toBe(5);
    expect(analysis.overall.recordedDays).toBe(3);
    expect(analysis.overall.workdaysWithoutRecords).toBe(2);
    expect(analysis.overall.recordedSlots).toBe(5);
  });

  it('resume a meta horária praticada', () => {
    expect(analysis.overall.hourlyTarget).toEqual({
      average: 40,
      min: 40,
      max: 40,
    });
  });

  it('mostra a variação da meta quando ela muda', () => {
    const a = calc(
      [r('2026-10-05', B1, 40, 40), r('2026-10-05', B2, 60, 60)],
      ...WEEK,
    );
    expect(a.overall.hourlyTarget).toEqual({ average: 50, min: 40, max: 60 });
  });

  it('destaca o pior dia e os melhores/piores horários', () => {
    expect(analysis.overall.worstDay).toEqual({
      date: '2026-10-06',
      efficiency: 25,
    });
    expect(analysis.overall.bestDay?.efficiency).toBe(100);
    expect(analysis.overall.worstSlot?.timeSlot).toBe(B2);
    expect(analysis.overall.bestSlot?.timeSlot).toBe(B1);
  });
});

describe('calculatePerformance: dados ausentes', () => {
  const analysis = calc(baseRecords, ...WEEK);

  it('lista os dias úteis do período, inclusive os sem registro, e deixa o fim de semana de fora', () => {
    expect(analysis.days.map((d) => d.date)).toEqual([
      '2026-10-05',
      '2026-10-06',
      '2026-10-07',
      '2026-10-08',
      '2026-10-09',
    ]);
  });

  it('dia sem registro não vira zero: fica sem eficiência e sem dados', () => {
    const quarta = analysis.days[2];
    expect(quarta.recorded).toBe(false);
    expect(quarta.efficiency).toBeNull();
    expect(quarta.status).toBe('no-data');
    expect(quarta.target).toBe(0);
    expect(quarta.hours.every((h) => !h.recorded && h.produced === null)).toBe(
      true,
    );
  });

  it('hora sem registro é diferente de hora registrada com zero produzido', () => {
    const terca = analysis.days[1];
    const zerada = terca.hours.find((h) => h.timeSlot === B2);
    const ausente = terca.hours.find((h) => h.timeSlot === '09:15 - 10:00');
    expect(zerada).toMatchObject({
      recorded: true,
      produced: 0,
      target: 40,
      efficiency: 0,
    });
    expect(ausente).toMatchObject({
      recorded: false,
      produced: null,
      target: null,
      efficiency: null,
    });
  });

  it('o total de um dia considera só as horas registradas', () => {
    expect(analysis.days[3]).toMatchObject({
      target: 40,
      produced: 40,
      efficiency: 100,
      status: 'on-target',
    });
  });

  it('inclui o fim de semana quando houve produção', () => {
    const a = calc([...baseRecords, r('2026-10-10', B1, 40, 30)], ...WEEK);
    expect(a.days.map((d) => d.date)).toContain('2026-10-10');
    expect(a.trend.byWeekday.map((p) => p.weekday)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('sem nenhum registro, tudo fica vazio e não quebra', () => {
    const empty = calc([], ...WEEK);
    expect(empty.overall).toMatchObject({
      totalTarget: 0,
      totalProduced: 0,
      overallEfficiency: null,
      status: 'no-data',
      averageDailyEfficiency: null,
      percentDaysOnTarget: null,
      recordedDays: 0,
      recordedSlots: 0,
      bestDay: null,
      worstDay: null,
      bestSlot: null,
      worstSlot: null,
    });
    expect(empty.overall.hourlyTarget).toEqual({
      average: null,
      min: null,
      max: null,
    });
    expect(empty.overall.consistency.level).toBe('insufficient');
    expect(empty.days).toHaveLength(5);
    expect(
      empty.slots.every((h) => h.status === 'no-data' && h.efficiency === null),
    ).toBe(true);
    expect(empty.critical).toMatchObject({
      totalDays: 0,
      days: [],
      slots: [],
      occurrences: [],
      totalOccurrences: 0,
    });
    expect(empty.trend.direction).toBe('insufficient');
    expect(empty.trend.line.every((v) => v === null)).toBe(true);
    expect(empty.trend.weekly).toHaveLength(1);
  });

  it('meta zero em legado não gera eficiência nem divisão por zero', () => {
    const a = calc([r('2026-10-05', B1, 0, 5)], ...WEEK);
    expect(a.days[0]).toMatchObject({
      recorded: true,
      produced: 5,
      target: 0,
      efficiency: null,
      status: 'no-data',
    });
    expect(a.overall.overallEfficiency).toBeNull();
  });

  it('registros fora do período são ignorados', () => {
    const a = calc(
      [r('2026-10-04', B1, 40, 40), r('2026-10-12', B1, 40, 40)],
      ...WEEK,
    );
    expect(a.overall.recordedSlots).toBe(0);
  });
});

describe('calculatePerformance: faixas de horário', () => {
  const analysis = calc(baseRecords, ...WEEK);

  it('sempre traz todas as faixas padrão, na ordem do dia', () => {
    expect(analysis.slots).toHaveLength(9);
    expect(analysis.slots[0].timeSlot).toBe(B1);
    expect(analysis.slots[8].timeSlot).toBe('16:00 - 17:12');
  });

  it('agrega meta e realizado por faixa e conta dias abaixo da meta e zerados', () => {
    const first = analysis.slots[0];
    expect(first).toMatchObject({
      recordedDays: 3,
      target: 120,
      produced: 98,
      daysBelowTarget: 2,
      zeroDays: 0,
    });
    expect(first.efficiency).toBeCloseTo(81.67, 1);
    expect(first.averageTarget).toBe(40);
    expect(first.averageProduced).toBeCloseTo(32.67, 1);
    expect(first.status).toBe('near-target');

    const second = analysis.slots[1];
    expect(second).toMatchObject({
      recordedDays: 2,
      target: 80,
      produced: 42,
      daysBelowTarget: 1,
      zeroDays: 1,
      status: 'critical',
    });
  });

  it('faixa que nunca foi registrada fica sem dados', () => {
    expect(analysis.slots[2]).toMatchObject({
      timeSlot: '09:15 - 10:00',
      recordedDays: 0,
      efficiency: null,
      averageTarget: null,
      averageProduced: null,
      status: 'no-data',
    });
  });

  it('inclui uma faixa fora do padrão na posição certa, ausente nos outros dias', () => {
    const a = calc(
      [r('2026-10-05', '12:00 - 13:00', 40, 40), r('2026-10-06', B1, 40, 40)],
      ...WEEK,
    );
    const slots = a.slots.map((h) => h.timeSlot);
    expect(slots.indexOf('12:00 - 13:00')).toBe(
      slots.indexOf('11:00 - 12:00') + 1,
    );
    const terca = a.days[1].hours.find((h) => h.timeSlot === '12:00 - 13:00');
    expect(terca.recorded).toBe(false);
  });

  it('soma registros da mesma faixa no mesmo dia (duas fichas)', () => {
    const a = calc(
      [r('2026-10-05', B1, 40, 10), r('2026-10-05', B1, 40, 20)],
      ...WEEK,
    );
    expect(a.days[0].hours[0]).toMatchObject({ target: 80, produced: 30 });
    expect(a.slots[0].recordedDays).toBe(1);
  });
});

describe('calculatePerformance: consistência', () => {
  const daily = (values: number[]) =>
    calc(
      values.map((v, i) => r(`2026-10-0${5 + i}`, B1, 100, v)),
      ...WEEK,
    ).overall.consistency;

  it('desempenho estável é "alta" (CV até 10%)', () => {
    const c = daily([100, 102, 98]);
    expect(c.level).toBe('high');
    expect(c.standardDeviation).toBeCloseTo(2);
    expect(c.coefficientOfVariation).toBeCloseTo(2);
  });

  it('oscilação média é "moderada" (até 20%)', () => {
    const c = daily([100, 85, 115]);
    expect(c.level).toBe('moderate');
    expect(c.coefficientOfVariation).toBeCloseTo(15);
  });

  it('oscilação grande é "baixa" consistência', () => {
    const c = daily([100, 60, 140]);
    expect(c.level).toBe('low');
    expect(c.coefficientOfVariation).toBeCloseTo(40);
  });

  it('com menos de 3 dias não conclui nada', () => {
    expect(daily([100, 50])).toMatchObject({
      level: 'insufficient',
      coefficientOfVariation: null,
      consideredDays: 2,
    });
  });
});

describe('calculatePerformance: dias e horários críticos', () => {
  const analysis = calc(baseRecords, ...WEEK);

  it('dia abaixo de 80% é crítico, com déficit e desvio', () => {
    expect(analysis.critical.threshold).toBe(80);
    expect(analysis.critical.totalDays).toBe(1);
    expect(analysis.critical.days[0]).toEqual({
      date: '2026-10-06',
      weekday: 2,
      target: 80,
      produced: 20,
      deficit: 60,
      efficiency: 25,
      deviation: -75,
    });
  });

  it('faixa abaixo de 80% no período é horário crítico (81,7% não é)', () => {
    expect(analysis.critical.slots.map((h) => h.timeSlot)).toEqual([B2]);
    expect(analysis.critical.slots[0]).toMatchObject({
      daysBelowTarget: 1,
      recordedDays: 2,
      deficit: 38,
    });
  });

  it('lista as piores ocorrências (dia × faixa) pelo maior déficit', () => {
    expect(analysis.critical.totalOccurrences).toBe(2);
    expect(
      analysis.critical.occurrences.map((o) => [
        o.date,
        o.timeSlot,
        o.deficit,
        o.efficiency,
      ]),
    ).toEqual([
      ['2026-10-06', B2, 40, 0],
      ['2026-10-06', B1, 20, 50],
    ]);
  });

  it('limita a lista a 10 itens mas informa o total', () => {
    const records = Array.from({ length: 12 }, (_, i) => {
      const day =
        i < 5
          ? `2026-10-0${5 + i}`
          : i < 10
            ? `2026-10-${12 + (i - 5)}`
            : `2026-10-${19 + (i - 10)}`;
      return r(day, B1, 100 + i, 50);
    });
    const a = calc(records, '2026-10-05', '2026-10-25');
    expect(a.critical.totalDays).toBe(12);
    expect(a.critical.days).toHaveLength(10);
    expect(a.critical.days[0].deficit).toBe(111 - 50 + 0);
    expect(a.critical.days.map((d) => d.deficit)).toEqual(
      [...a.critical.days.map((d) => d.deficit)].sort((x, y) => y - x),
    );
  });
});

describe('calculatePerformance: tendência', () => {
  const series = (values: number[]) => {
    const days = ['05', '06', '07', '08', '09', '12', '13', '14', '15', '16'];
    return calc(
      values.map((v, i) => r(`2026-10-${days[i]}`, B1, 100, v)),
      '2026-10-05',
      '2026-10-18',
    ).trend;
  };

  it('detecta produtividade subindo', () => {
    const t = series([70, 73, 76, 79, 82, 85, 88, 91, 94, 97]);
    expect(t.direction).toBe('rising');
    expect(t.periodChange).toBeGreaterThan(20);
    expect(t.r2).toBeGreaterThan(0.95);
    expect(t.line).toHaveLength(10);
    expect(t.line.every((v) => typeof v === 'number')).toBe(true);
  });

  it('detecta produtividade caindo', () => {
    expect(series([97, 94, 91, 88, 85, 82, 79, 76, 73, 70]).direction).toBe(
      'falling',
    );
  });

  it('oscilação sem rumo é "estável"', () => {
    expect(series([90, 92, 90, 92, 90, 92, 90, 92, 90, 92]).direction).toBe(
      'stable',
    );
  });

  it('com menos de 5 dias não afirma tendência nem desenha a linha', () => {
    const t = calc(
      [
        r('2026-10-05', B1, 100, 60),
        r('2026-10-06', B1, 100, 70),
        r('2026-10-07', B1, 100, 80),
        r('2026-10-08', B1, 100, 90),
      ],
      ...WEEK,
    ).trend;
    expect(t.direction).toBe('insufficient');
    expect(t.slopePerDay).toBeNull();
    expect(t.line.every((v) => v === null)).toBe(true);
  });

  it('média móvel de 3 dias com registro, pulando os dias sem registro', () => {
    const t = calc(baseRecords, ...WEEK).trend;
    expect(t.movingAverage).toEqual([100, 62.5, null, 75, null]);
  });

  it('agrupa por semana (segunda a domingo), cortando nas pontas do período', () => {
    const t = calc(
      [r('2026-10-01', B1, 100, 90), r('2026-10-13', B1, 100, 110)],
      '2026-10-01',
      '2026-10-14',
    ).trend;
    const round = (v: number | null) =>
      v === null ? null : Math.round(v * 100) / 100;
    expect(
      t.weekly.map((s) => [
        s.start,
        s.end,
        s.recordedDays,
        round(s.efficiency),
      ]),
    ).toEqual([
      ['2026-10-01', '2026-10-04', 1, 90],
      ['2026-10-05', '2026-10-11', 0, null],
      ['2026-10-12', '2026-10-14', 1, 110],
    ]);
  });

  it('resume por dia da semana, de segunda a sexta, mesmo sem registro', () => {
    const p = calc(baseRecords, ...WEEK).trend.byWeekday;
    expect(p.map((x) => x.weekday)).toEqual([1, 2, 3, 4, 5]);
    expect(p.map((x) => x.efficiency)).toEqual([100, 25, null, 100, null]);
    expect(p[2].recordedDays).toBe(0);
  });
});
