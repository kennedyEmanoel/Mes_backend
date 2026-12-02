import { efficiency } from '../common/utils/labels.util';
import { sumRecords } from '../production-cards/production-cards.mapper';

/** Quantas pessoas aparecem em "melhores" e "piores" do dia. */
export const RANKING_SIZE = 3;

export interface Totals {
  produced: number;
  target: number;
  efficiency: number | null;
}

export interface OperatorRecord {
  operatorId: number;
  name: string;
  date: string;
  produced: number;
  target: number;
}

export interface OperatorPerformance extends Totals {
  operatorId: number;
  name: string;
}

export function toTotals(produced: number, target: number): Totals {
  return { produced, target, efficiency: efficiency(produced, target) };
}

/**
 * Eficiência de cada operador no conjunto de registros: soma tudo o que produziu
 * e tudo o que tinha de meta (em qualquer cartão) e só então divide. Assim um dia
 * com 9 faixas pesa mais que um dia com 1, o que não aconteceria com a média das %.
 * Quem não tem meta no período (efficiency null) fica de fora.
 */
export function performanceByOperator(
  records: OperatorRecord[],
): OperatorPerformance[] {
  const groups = new Map<number, { name: string; records: OperatorRecord[] }>();
  for (const record of records) {
    const group = groups.get(record.operatorId) ?? {
      name: record.name,
      records: [],
    };
    group.records.push(record);
    groups.set(record.operatorId, group);
  }

  return [...groups.entries()]
    .map(([operatorId, group]) => {
      const total = sumRecords(group.records);
      return {
        operatorId,
        name: group.name,
        ...toTotals(total.produced, total.target),
      };
    })
    .filter((operator) => operator.efficiency !== null);
}

/** Do pior para o melhor; empate decidido pelo nome para a ordem não "pular" entre consultas. */
export function byEfficiencyAsc(
  a: OperatorPerformance,
  b: OperatorPerformance,
) {
  return (
    (a.efficiency ?? 0) - (b.efficiency ?? 0) || a.name.localeCompare(b.name)
  );
}

export function below(
  operators: OperatorPerformance[],
  threshold: number,
): OperatorPerformance[] {
  return operators
    .filter((o) => o.efficiency !== null && o.efficiency < threshold)
    .sort(byEfficiencyAsc);
}

/**
 * 3 melhores e 3 piores. Com menos de 6 pessoas as listas não repetem ninguém:
 * os piores saem só de quem sobrou depois dos melhores (com 4 operadores: 3 + 1).
 */
export function ranking(operators: OperatorPerformance[]) {
  const best = [...operators].sort(
    (a, b) =>
      (b.efficiency ?? 0) - (a.efficiency ?? 0) || a.name.localeCompare(b.name),
  );
  const top = best.slice(0, RANKING_SIZE);
  const bottom = best
    .slice(Math.max(RANKING_SIZE, best.length - RANKING_SIZE))
    .reverse();
  return { top, bottom };
}
