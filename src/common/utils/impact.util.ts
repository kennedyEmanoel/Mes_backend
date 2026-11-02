import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface DeleteImpact {
  cards: number;
  cardOperators: number;
  hourlyRecords: number;
  variations: number;
}

export async function cardsImpact(
  prisma: PrismaService,
  where: Prisma.ProductionCardWhereInput,
  variations = 0,
): Promise<DeleteImpact> {
  const [cards, cardOperators, hourlyRecords] = await Promise.all([
    prisma.productionCard.count({ where }),
    prisma.cardOperator.count({ where: { card: where } }),
    prisma.hourlyRecord.count({ where: { cardOperator: { card: where } } }),
  ]);
  return { cards, cardOperators, hourlyRecords, variations };
}
