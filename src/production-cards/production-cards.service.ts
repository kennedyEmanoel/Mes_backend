import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { isUniqueViolation } from '../prisma/prisma-exception.filter';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import {
  branchScope,
  requestedBranchId,
} from '../auth/utils/branch-scope.util';
import { BranchQueryDto } from '../common/dto/branch-query.dto';
import { dateToIso, isoToDate } from '../common/utils/date.util';
import { cardsImpact } from '../common/utils/impact.util';
import { efficiency, productLabel } from '../common/utils/labels.util';
import { TimeSlotsService } from '../time-slots/time-slots.service';
import { AddOperatorDto } from './dto/add-operator.dto';
import { DayCardsQueryDto } from './dto/day-cards-query.dto';
import { DaysQueryDto } from './dto/days-query.dto';
import { FindCardQueryDto } from './dto/find-card-query.dto';
import { OpenCardDto } from './dto/open-card.dto';
import { UpdateDefaultTargetDto } from './dto/update-default-target.dto';
import { UpsertRecordDto } from './dto/upsert-record.dto';
import {
  cardInclude,
  cardLabels,
  cardOperatorInclude,
  dayCardsOrderBy,
  recordSelect,
  sumRecords,
  toCardOperatorResponse,
  toCardResponse,
} from './production-cards.mapper';

interface CardKey {
  branchId: number;
  date: Date;
  productId: number;
  stepTemplateId: number;
  variationId: number | null;
}

export interface DayWithCards {
  date: string;
  cards: number;
  totalProduced: number;
  totalTarget: number;
}

const DEFAULT_DAYS_LIMIT = 14;

@Injectable()
export class ProductionCardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly timeSlots: TimeSlotsService,
  ) {}

  async open(dto: OpenCardDto, currentUser: AuthenticatedUser) {
    const key = this.cardKey(dto, currentUser);
    const existing = await this.findByKey(key);
    if (existing) {
      return { card: toCardResponse(existing), created: false };
    }

    await this.ensureUsable(key);
    try {
      const card = await this.prisma.productionCard.create({
        data: { ...key, defaultHourlyTarget: dto.default_hourly_target },
        include: cardInclude,
      });
      return { card: toCardResponse(card), created: true };
    } catch (error) {
      const raced = isUniqueViolation(error) ? await this.findByKey(key) : null;
      if (!raced) throw error;
      return { card: toCardResponse(raced), created: false };
    }
  }

  async find(query: FindCardQueryDto, currentUser: AuthenticatedUser) {
    const card = await this.findByKey(this.cardKey(query, currentUser));
    return { card: card ? toCardResponse(card) : null };
  }

  async findOne(id: number, currentUser: AuthenticatedUser) {
    const card = await this.prisma.productionCard.findFirst({
      where: { id, ...branchScope(currentUser) },
      include: cardInclude,
    });
    if (!card) {
      throw new NotFoundException('Cartão não encontrado.');
    }
    return toCardResponse(card);
  }

  async impact(id: number, currentUser: AuthenticatedUser) {
    await this.cardOrFail(id, currentUser);
    return cardsImpact(this.prisma, { id });
  }

  async remove(id: number, currentUser: AuthenticatedUser) {
    const card = await this.findOne(id, currentUser);
    await this.prisma.productionCard.delete({ where: { id } });
    return card;
  }

  async updateDefaultTarget(
    id: number,
    dto: UpdateDefaultTargetDto,
    currentUser: AuthenticatedUser,
  ) {
    await this.cardOrFail(id, currentUser);
    const card = await this.prisma.productionCard.update({
      where: { id },
      data: { defaultHourlyTarget: dto.default_hourly_target },
      include: cardInclude,
    });
    return toCardResponse(card);
  }

  async addOperator(
    cardId: number,
    dto: AddOperatorDto,
    currentUser: AuthenticatedUser,
  ) {
    const card = await this.cardOrFail(cardId, currentUser);
    const where = {
      cardId_operatorId: { cardId, operatorId: dto.operator_id },
    };
    const existing = await this.prisma.cardOperator.findUnique({
      where,
      include: cardOperatorInclude,
    });
    if (existing) {
      return { cardOperator: toCardOperatorResponse(existing), created: false };
    }

    const operator = await this.prisma.operator.findUnique({
      where: { id: dto.operator_id },
    });
    if (!operator) {
      throw new NotFoundException('Operador não encontrado.');
    }
    if (operator.branchId !== card.branchId) {
      throw new BadRequestException(
        `O operador ${operator.name} é de outra filial.`,
      );
    }
    if (!operator.active) {
      throw new BadRequestException(
        `O operador ${operator.name} está inativo.`,
      );
    }

    const { _max } = await this.prisma.cardOperator.aggregate({
      where: { cardId },
      _max: { orderIndex: true },
    });
    try {
      const cardOperator = await this.prisma.cardOperator.create({
        data: {
          cardId,
          operatorId: operator.id,
          orderIndex: (_max.orderIndex ?? -1) + 1,
        },
        include: cardOperatorInclude,
      });
      return {
        cardOperator: toCardOperatorResponse(cardOperator),
        created: true,
      };
    } catch (error) {
      const raced = isUniqueViolation(error)
        ? await this.prisma.cardOperator.findUnique({
            where,
            include: cardOperatorInclude,
          })
        : null;
      if (!raced) throw error;
      return { cardOperator: toCardOperatorResponse(raced), created: false };
    }
  }

  async removeOperator(cardOperatorId: number, currentUser: AuthenticatedUser) {
    const cardOperator = await this.prisma.cardOperator.findFirst({
      where: { id: cardOperatorId, card: branchScope(currentUser) },
      include: cardOperatorInclude,
    });
    if (!cardOperator) {
      throw new NotFoundException('Operador não encontrado neste cartão.');
    }
    await this.prisma.cardOperator.delete({ where: { id: cardOperatorId } });
    return toCardOperatorResponse(cardOperator);
  }

  async upsertRecord(
    cardOperatorId: number,
    dto: UpsertRecordDto,
    currentUser: AuthenticatedUser,
  ) {
    const cardOperator = await this.prisma.cardOperator.findFirst({
      where: { id: cardOperatorId, card: branchScope(currentUser) },
      select: { card: { select: { date: true } } },
    });
    if (!cardOperator) {
      throw new NotFoundException('Operador não encontrado neste cartão.');
    }

    const grid = await this.timeSlots.find(dateToIso(cardOperator.card.date));
    if (!grid.some((slot) => slot.label === dto.time_slot)) {
      throw new BadRequestException(
        `A faixa "${dto.time_slot}" não faz parte da grade de horários deste dia.`,
      );
    }

    const { time_slot: timeSlot, target, produced } = dto;
    return this.prisma.hourlyRecord.upsert({
      where: { cardOperatorId_timeSlot: { cardOperatorId, timeSlot } },
      create: { cardOperatorId, timeSlot, target, produced },
      update: { target, produced },
      select: recordSelect,
    });
  }

  days(query: DaysQueryDto, currentUser: AuthenticatedUser) {
    const branchId = requestedBranchId(currentUser, query.branch_id);
    const branchFilter =
      branchId === null
        ? Prisma.empty
        : Prisma.sql`WHERE c."branchId" = ${branchId}`;
    return this.prisma.$queryRaw<DayWithCards[]>`
      SELECT to_char(c.date, 'YYYY-MM-DD') AS date,
             count(DISTINCT c.id)::int AS cards,
             coalesce(sum(r.produced), 0)::int AS "totalProduced",
             coalesce(sum(r.target), 0)::int AS "totalTarget"
      FROM production_cards c
      LEFT JOIN card_operators co ON co."cardId" = c.id
      LEFT JOIN hourly_records r ON r."cardOperatorId" = co.id
      ${branchFilter}
      GROUP BY c.date
      ORDER BY c.date DESC
      LIMIT ${query.limit ?? DEFAULT_DAYS_LIMIT}`;
  }

  async dayCards(query: DayCardsQueryDto, currentUser: AuthenticatedUser) {
    const branchId = requestedBranchId(currentUser, query.branch_id);
    const cards = await this.findDayCards(query.date, branchId);
    return cards.map((card) => {
      const total = sumRecords(card.operators.flatMap((o) => o.records));
      return {
        id: card.id,
        ...cardLabels(card),
        operators: card.operators.length,
        totalProduced: total.produced,
        totalTarget: total.target,
        efficiency: efficiency(total.produced, total.target),
      };
    });
  }

  findDayCards(date: string, branchId: number | null, productId?: number) {
    return this.prisma.productionCard.findMany({
      where: {
        date: isoToDate(date),
        ...(branchId === null ? {} : { branchId }),
        ...(productId ? { productId } : {}),
      },
      include: cardInclude,
      orderBy: dayCardsOrderBy,
    });
  }

  async options(query: BranchQueryDto, currentUser: AuthenticatedUser) {
    const branchId = requestedBranchId(currentUser, query.branch_id);
    const [products, stepTemplates, operators] = await Promise.all([
      this.prisma.product.findMany({
        where: { active: true },
        orderBy: [
          { commercialName: 'asc' },
          { version: { sort: 'asc', nulls: 'first' } },
        ],
        select: { id: true, commercialName: true, version: true },
      }),
      this.prisma.stepTemplate.findMany({
        where: { active: true },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          name: true,
          variations: {
            where: { active: true },
            orderBy: { id: 'asc' },
            select: { id: true, name: true },
          },
        },
      }),
      // Operadores = usuários com cargo "operator" (cada um tem o seu registro ligado por userId).
      this.prisma.operator.findMany({
        where: {
          active: true,
          userId: { not: null },
          ...(branchId === null ? {} : { branchId }),
        },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, branchId: true },
      }),
    ]);
    return {
      products: products.map((p) => ({
        id: p.id,
        label: productLabel(p.commercialName, p.version),
      })),
      stepTemplates,
      operators,
    };
  }

  private cardKey(
    dto: FindCardQueryDto,
    currentUser: AuthenticatedUser,
  ): CardKey {
    const branchId = requestedBranchId(currentUser, dto.branch_id);
    if (branchId === null) {
      throw new BadRequestException('Informe a filial do cartão.');
    }
    return {
      branchId,
      date: isoToDate(dto.date),
      productId: dto.product_id,
      stepTemplateId: dto.step_template_id,
      variationId: dto.variation_id ?? null,
    };
  }

  private findByKey(key: CardKey) {
    return this.prisma.productionCard.findFirst({
      where: key,
      include: cardInclude,
    });
  }

  private async cardOrFail(id: number, currentUser: AuthenticatedUser) {
    const card = await this.prisma.productionCard.findFirst({
      where: { id, ...branchScope(currentUser) },
      select: { id: true, branchId: true },
    });
    if (!card) {
      throw new NotFoundException('Cartão não encontrado.');
    }
    return card;
  }

  private async ensureUsable(key: CardKey) {
    const [branch, product, stepTemplate, variation] = await Promise.all([
      this.prisma.branch.findUnique({ where: { id: key.branchId } }),
      this.prisma.product.findUnique({ where: { id: key.productId } }),
      this.prisma.stepTemplate.findUnique({
        where: { id: key.stepTemplateId },
      }),
      key.variationId === null
        ? null
        : this.prisma.stepVariation.findUnique({
            where: { id: key.variationId },
          }),
    ]);

    if (!branch) {
      throw new NotFoundException('Filial não encontrada.');
    }
    if (!product) {
      throw new NotFoundException('Produto não encontrado.');
    }
    if (!product.active) {
      throw new BadRequestException(
        `O produto ${productLabel(product.commercialName, product.version)} está inativo.`,
      );
    }
    if (!stepTemplate) {
      throw new NotFoundException('Etapa não encontrada.');
    }
    if (!stepTemplate.active) {
      throw new BadRequestException(
        `A etapa ${stepTemplate.name} está inativa.`,
      );
    }
    if (key.variationId === null) {
      return;
    }
    if (!variation) {
      throw new NotFoundException('Variação não encontrada.');
    }
    if (variation.stepTemplateId !== stepTemplate.id) {
      throw new BadRequestException(
        `A variação ${variation.name} não pertence à etapa ${stepTemplate.name}.`,
      );
    }
    if (!variation.active) {
      throw new BadRequestException(
        `A variação ${variation.name} está inativa.`,
      );
    }
  }
}
