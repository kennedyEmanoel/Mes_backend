import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { requestedBranchId } from '../auth/utils/branch-scope.util';
import { efficiency, productLabel } from '../common/utils/labels.util';
import { ProductionCardsService } from '../production-cards/production-cards.service';
import {
  cardLabels,
  sumRecords,
} from '../production-cards/production-cards.mapper';
import { DashboardQueryDto } from './dto/dashboard-query.dto';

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
}
