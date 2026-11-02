import { Prisma } from '@prisma/client';
import { dateToIso } from '../common/utils/date.util';
import { productLabel, stepLabel } from '../common/utils/labels.util';

export const recordSelect = {
  id: true,
  timeSlot: true,
  target: true,
  produced: true,
} satisfies Prisma.HourlyRecordSelect;

export const cardOperatorInclude = {
  operator: { select: { name: true } },
  records: { orderBy: { timeSlot: 'asc' }, select: recordSelect },
} satisfies Prisma.CardOperatorInclude;

export const cardInclude = {
  product: { select: { commercialName: true, version: true } },
  stepTemplate: { select: { name: true } },
  variation: { select: { name: true } },
  operators: {
    orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }],
    include: cardOperatorInclude,
  },
} satisfies Prisma.ProductionCardInclude;

/** Ordem do dia: etapa, sem variação primeiro, produto, cartão. */
export const dayCardsOrderBy = [
  { stepTemplateId: 'asc' },
  { variationId: { sort: 'asc', nulls: 'first' } },
  { product: { commercialName: 'asc' } },
  { id: 'asc' },
] satisfies Prisma.ProductionCardOrderByWithRelationInput[];

type CardOperatorWithDetails = Prisma.CardOperatorGetPayload<{
  include: typeof cardOperatorInclude;
}>;
export type CardWithDetails = Prisma.ProductionCardGetPayload<{
  include: typeof cardInclude;
}>;

export function toCardOperatorResponse(cardOperator: CardOperatorWithDetails) {
  return {
    id: cardOperator.id,
    operatorId: cardOperator.operatorId,
    name: cardOperator.operator.name,
    orderIndex: cardOperator.orderIndex,
    records: cardOperator.records,
  };
}

export function cardLabels(card: CardWithDetails) {
  const variation = card.variation?.name ?? null;
  return {
    stepTemplate: card.stepTemplate.name,
    variation,
    label: stepLabel(card.stepTemplate.name, variation),
    product: productLabel(card.product.commercialName, card.product.version),
  };
}

export function toCardResponse(card: CardWithDetails) {
  return {
    id: card.id,
    date: dateToIso(card.date),
    branchId: card.branchId,
    productId: card.productId,
    stepTemplateId: card.stepTemplateId,
    variationId: card.variationId,
    ...cardLabels(card),
    defaultHourlyTarget: card.defaultHourlyTarget,
    operators: card.operators.map(toCardOperatorResponse),
  };
}

export function sumRecords(records: { produced: number; target: number }[]) {
  return records.reduce(
    (total, record) => ({
      produced: total.produced + record.produced,
      target: total.target + record.target,
    }),
    { produced: 0, target: 0 },
  );
}
