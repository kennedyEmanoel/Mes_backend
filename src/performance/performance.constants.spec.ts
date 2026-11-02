import { efficiencyStatus, validatePeriod } from './performance.constants';

describe('validatePeriod', () => {
  it('aceita exatamente 7 dias (1 semana, contando as duas pontas)', () => {
    expect(validatePeriod('2026-10-05', '2026-10-11')).toBeNull();
  });

  it('recusa 6 dias ou menos, informando quantos foram escolhidos', () => {
    expect(validatePeriod('2026-10-05', '2026-10-10')).toMatch(
      /pelo menos 7 dias.*6 dias/,
    );
    expect(validatePeriod('2026-10-05', '2026-10-05')).toMatch(/1 dia\./);
  });

  it('recusa data inicial depois da final', () => {
    expect(validatePeriod('2026-10-11', '2026-10-05')).toMatch(
      /não pode ser depois/,
    );
  });

  it('recusa datas ausentes, inválidas ou de outro tipo', () => {
    expect(validatePeriod('', '2026-10-11')).toMatch(/Informe/);
    expect(validatePeriod('2026-02-30', '2026-10-11')).toMatch(/Informe/);
    expect(validatePeriod(undefined, undefined)).toMatch(/Informe/);
    expect(validatePeriod(20261005, '2026-10-11')).toMatch(/Informe/);
  });

  it('limita o período a 366 dias', () => {
    expect(validatePeriod('2026-01-01', '2026-12-31')).toBeNull();
    expect(validatePeriod('2026-01-01', '2027-01-01')).toBeNull();
    expect(validatePeriod('2026-01-01', '2027-01-02')).toMatch(
      /no máximo 366 dias.*367/,
    );
  });
});

describe('efficiencyStatus', () => {
  it('classifica pelos mesmos cortes das telas de produção', () => {
    expect(efficiencyStatus(150)).toBe('on-target');
    expect(efficiencyStatus(100)).toBe('on-target');
    expect(efficiencyStatus(99.99)).toBe('near-target');
    expect(efficiencyStatus(80)).toBe('near-target');
    expect(efficiencyStatus(79.99)).toBe('critical');
    expect(efficiencyStatus(0)).toBe('critical');
    expect(efficiencyStatus(null)).toBe('no-data');
  });
});
