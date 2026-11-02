import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import {
  branchScope,
  requestedBranchId,
} from '../auth/utils/branch-scope.util';
import { BranchQueryDto } from '../common/dto/branch-query.dto';
import { dateToIso, daysBetween, isoToDate } from '../common/utils/date.util';
import { productLabel } from '../common/utils/labels.util';
import { TimeSlotsService } from '../time-slots/time-slots.service';
import { PerformanceQueryDto } from './dto/performance-query.dto';
import { calculatePerformance } from './performance.calc';
import {
  validatePeriod,
  type PerformanceAnalysis,
  type PerformanceFilter,
  type PerformanceOption,
  type PerformanceRecord,
} from './performance.constants';

interface OptionRow extends Omit<PerformanceOption, 'product'> {
  productName: string;
  productVersion: string | null;
}

@Injectable()
export class PerformanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly timeSlots: TimeSlotsService,
  ) {}

  /** Combinações operador × produto × etapa × variação que têm registro (base dos selects em cascata). */
  async options(
    query: BranchQueryDto,
    currentUser: AuthenticatedUser,
  ): Promise<PerformanceOption[]> {
    const branchId = requestedBranchId(currentUser, query.branch_id);
    const branchFilter =
      branchId === null
        ? Prisma.empty
        : Prisma.sql`WHERE c."branchId" = ${branchId}`;
    const rows = await this.prisma.$queryRaw<OptionRow[]>`
      SELECT o.id AS "operatorId", o.name AS operator, o.active AS "operatorActive",
             p.id AS "productId", p.commercial_name AS "productName", p.version AS "productVersion",
             s.id AS "stepTemplateId", s.name AS "stepTemplate",
             c."variationId" AS "variationId", v.name AS variation,
             to_char(min(c.date), 'YYYY-MM-DD') AS "firstDate",
             to_char(max(c.date), 'YYYY-MM-DD') AS "lastDate",
             count(DISTINCT c.date)::int AS days
      FROM hourly_records r
      JOIN card_operators co ON co.id = r."cardOperatorId"
      JOIN production_cards c ON c.id = co."cardId"
      JOIN operators o ON o.id = co."operatorId"
      JOIN products p ON p.id = c."productId"
      JOIN step_templates s ON s.id = c."stepTemplateId"
      LEFT JOIN step_variations v ON v.id = c."variationId"
      ${branchFilter}
      GROUP BY o.id, p.id, s.id, c."variationId", v.name
      ORDER BY o.name, p.commercial_name, s.id, c."variationId" NULLS FIRST`;

    return rows.map((row) => ({
      operatorId: row.operatorId,
      operator: row.operator,
      operatorActive: row.operatorActive,
      productId: row.productId,
      product: productLabel(row.productName, row.productVersion),
      stepTemplateId: row.stepTemplateId,
      stepTemplate: row.stepTemplate,
      variationId: row.variationId,
      variation: row.variation,
      firstDate: row.firstDate,
      lastDate: row.lastDate,
      days: row.days,
    }));
  }

  async analyze(
    query: PerformanceQueryDto,
    currentUser: AuthenticatedUser,
  ): Promise<PerformanceAnalysis> {
    const {
      operator_id: operatorId,
      product_id: productId,
      step_template_id: stepTemplateId,
      variation,
      start,
      end,
    } = query;

    const periodError = validatePeriod(start, end);
    if (periodError) {
      throw new BadRequestException(periodError);
    }

    const [operator, product, stepTemplate] = await Promise.all([
      this.prisma.operator.findFirst({
        where: { id: operatorId, ...branchScope(currentUser) },
      }),
      this.prisma.product.findUnique({ where: { id: productId } }),
      this.prisma.stepTemplate.findUnique({ where: { id: stepTemplateId } }),
    ]);
    if (!operator) {
      throw new NotFoundException('Operador não encontrado.');
    }
    if (!product) {
      throw new NotFoundException('Produto não encontrado.');
    }
    if (!stepTemplate) {
      throw new NotFoundException('Etapa não encontrada.');
    }

    let variationLabel = variation === 'none' ? 'Sem variação' : 'Todas';
    if (typeof variation === 'number') {
      const found = await this.prisma.stepVariation.findUnique({
        where: { id: variation },
      });
      if (!found) {
        throw new NotFoundException('Variação não encontrada.');
      }
      if (found.stepTemplateId !== stepTemplateId) {
        throw new BadRequestException(
          `A variação ${found.name} não pertence à etapa ${stepTemplate.name}.`,
        );
      }
      variationLabel = found.name;
    }

    const [records, grid] = await Promise.all([
      this.findRecords({
        operatorId,
        productId,
        stepTemplateId,
        variation,
        start,
        end,
      }),
      this.timeSlots.find(),
    ]);

    return {
      filter: {
        operatorId,
        operator: operator.name,
        productId,
        product: productLabel(product.commercialName, product.version),
        stepTemplateId,
        stepTemplate: stepTemplate.name,
        variation,
        variationLabel,
        start,
        end,
        periodDays: daysBetween(start, end) + 1,
      },
      ...calculatePerformance(
        records,
        start,
        end,
        grid.map((slot) => slot.label),
      ),
    };
  }

  private async findRecords(
    filter: PerformanceFilter,
  ): Promise<PerformanceRecord[]> {
    const { variation } = filter;
    const rows = await this.prisma.hourlyRecord.findMany({
      where: {
        cardOperator: {
          operatorId: filter.operatorId,
          card: {
            productId: filter.productId,
            stepTemplateId: filter.stepTemplateId,
            date: { gte: isoToDate(filter.start), lte: isoToDate(filter.end) },
            ...(variation === 'all'
              ? {}
              : { variationId: variation === 'none' ? null : variation }),
          },
        },
      },
      select: {
        timeSlot: true,
        target: true,
        produced: true,
        cardOperator: { select: { card: { select: { date: true } } } },
      },
      orderBy: [
        { cardOperator: { card: { date: 'asc' } } },
        { timeSlot: 'asc' },
      ],
    });
    return rows.map((row) => ({
      date: dateToIso(row.cardOperator.card.date),
      timeSlot: row.timeSlot,
      target: row.target,
      produced: row.produced,
    }));
  }
}
