import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { requestedBranchId } from '../auth/utils/branch-scope.util';
import { dateToIso, isoToDate, startOfWeek } from '../common/utils/date.util';
import { efficiency, productLabel } from '../common/utils/labels.util';
import {
  CRITICAL_THRESHOLD,
  TARGET_THRESHOLD,
} from '../performance/performance.constants';
import { ProductionCardsService } from '../production-cards/production-cards.service';
import {
  cardLabels,
  sumRecords,
} from '../production-cards/production-cards.mapper';
import {
  below,
  OperatorRecord,
  performanceByOperator,
  ranking,
  toTotals,
} from './dashboard-summary.calc';
import { DashboardQueryDto } from './dto/dashboard-query.dto';
import { DashboardSummaryQueryDto } from './dto/dashboard-summary-query.dto';

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly productionCards: ProductionCardsService,
  ) {}

  /** Um item por cartão do dia. Com `time_slot`, os totais (por operador, do cartão e geral) consideram só essa faixa; `byHour` é sempre o dia todo. */
  async get(query: DashboardQueryDto, currentUser: AuthenticatedUser) {
    const branchId = requestedBranchId(currentUser, query.branch_id);
    const timeSlot = query.time_slot ?? null;

    let product = 'Todos';
    if (query.product_id) {
      const found = await this.prisma.product.findUnique({
        where: { id: query.product_id },
      });
      if (!found) {
        throw new NotFoundException('Produto não encontrado.');
      }
      product = productLabel(found.commercialName, found.version);
    }

    const cards = await this.productionCards.findDayCards(
      query.date,
      branchId,
      query.product_id,
    );
    const items = cards.map((card) => {
      const byOperator = card.operators.map((cardOperator) => {
        const records = timeSlot
          ? cardOperator.records.filter((r) => r.timeSlot === timeSlot)
          : cardOperator.records;
        const total = sumRecords(records);
        return {
          name: cardOperator.operator.name,
          totalProduced: total.produced,
          totalTarget: total.target,
        };
      });

      const hours = new Map<string, { produced: number; target: number }>();
      for (const record of card.operators.flatMap((o) => o.records)) {
        const hour = hours.get(record.timeSlot) ?? { produced: 0, target: 0 };
        hour.produced += record.produced;
        hour.target += record.target;
        hours.set(record.timeSlot, hour);
      }
      const byHour = [...hours.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([slot, total]) => ({ timeSlot: slot, ...total }));

      const total = sumRecords(
        byOperator.map((o) => ({
          produced: o.totalProduced,
          target: o.totalTarget,
        })),
      );
      return {
        cardId: card.id,
        ...cardLabels(card),
        totalProduced: total.produced,
        totalTarget: total.target,
        balance: total.produced - total.target,
        efficiency: efficiency(total.produced, total.target),
        byOperator,
        byHour,
      };
    });

    return {
      date: query.date,
      product,
      timeSlot,
      total: {
        produced: items.reduce((sum, item) => sum + item.totalProduced, 0),
        target: items.reduce((sum, item) => sum + item.totalTarget, 0),
      },
      cards: items,
    };
  }

  /**
   * Resumo da tela inicial: produção do dia (comparada ao último dia com produção)
   * e do mês, operadores críticos no dia e na semana, melhores/piores do dia e
   * etapas abaixo da meta hoje.
   */
  async summary(
    query: DashboardSummaryQueryDto,
    currentUser: AuthenticatedUser,
  ) {
    const branchId = requestedBranchId(currentUser, query.branch_id);
    const branch = branchId === null ? {} : { branchId };
    const date = query.date;
    const monthStart = `${date.slice(0, 8)}01`;
    const weekStart = startOfWeek(date);
    const recordsBetween = (start: string, end: string) => ({
      cardOperator: {
        card: {
          ...branch,
          date: { gte: isoToDate(start), lte: isoToDate(end) },
        },
      },
    });

    // Consultas independentes: rodam em paralelo.
    const [registered, month, previousDay, weekRecords, todayCards] =
      await Promise.all([
        this.prisma.operator.count({
          where: { active: true, userId: { not: null }, ...branch },
        }),
        // Só o total do mês: o banco soma (SUM) e devolve uma linha.
        this.prisma.hourlyRecord.aggregate({
          where: recordsBetween(monthStart, date),
          _sum: { produced: true, target: true },
        }),
        this.previousProductionDay(date, branch),
        // Por operador o Prisma não agrupa (operatorId está em CardOperator, não em
        // HourlyRecord), então vêm as linhas da semana e a soma é feita em JS.
        this.prisma.hourlyRecord.findMany({
          where: recordsBetween(weekStart, date),
          select: {
            produced: true,
            target: true,
            cardOperator: {
              select: {
                operatorId: true,
                operator: { select: { name: true } },
                card: { select: { date: true } },
              },
            },
          },
        }),
        this.productionCards.findDayCards(date, branchId),
      ]);

    const operatorRecords: OperatorRecord[] = weekRecords.map((r) => ({
      operatorId: r.cardOperator.operatorId,
      name: r.cardOperator.operator.name,
      date: dateToIso(r.cardOperator.card.date),
      produced: r.produced,
      target: r.target,
    }));
    const operatorsToday = performanceByOperator(
      operatorRecords.filter((r) => r.date === date),
    );
    const operatorsWeek = performanceByOperator(operatorRecords);

    const today = sumRecords(
      todayCards.flatMap((card) => card.operators.flatMap((o) => o.records)),
    );
    const stepsBelowTarget = todayCards
      .map((card) => {
        const total = sumRecords(card.operators.flatMap((o) => o.records));
        return {
          cardId: card.id,
          ...cardLabels(card),
          ...toTotals(total.produced, total.target),
        };
      })
      .filter((s) => s.efficiency !== null && s.efficiency < TARGET_THRESHOLD)
      .sort((a, b) => (a.efficiency ?? 0) - (b.efficiency ?? 0));

    return {
      date,
      today: toTotals(today.produced, today.target),
      previousDay,
      month: {
        start: monthStart,
        end: date,
        ...toTotals(month._sum.produced ?? 0, month._sum.target ?? 0),
      },
      week: { start: weekStart, end: date },
      operators: {
        registered,
        criticalToday: below(operatorsToday, CRITICAL_THRESHOLD),
        criticalWeek: below(operatorsWeek, CRITICAL_THRESHOLD),
        ...ranking(operatorsToday),
      },
      stepsBelowTarget,
    };
  }

  /**
   * Último dia antes de `date` que teve algum registro (pula fim de semana, feriado
   * e dias sem produção), com o total daquele dia. `null` se nunca houve produção.
   */
  private async previousProductionDay(
    date: string,
    branch: { branchId?: number },
  ) {
    const card = await this.prisma.productionCard.findFirst({
      where: {
        ...branch,
        date: { lt: isoToDate(date) },
        operators: { some: { records: { some: {} } } },
      },
      orderBy: { date: 'desc' },
      select: { date: true },
    });
    if (!card) return null;

    const total = await this.prisma.hourlyRecord.aggregate({
      where: { cardOperator: { card: { ...branch, date: card.date } } },
      _sum: { produced: true, target: true },
    });
    return {
      date: dateToIso(card.date),
      ...toTotals(total._sum.produced ?? 0, total._sum.target ?? 0),
    };
  }
}
