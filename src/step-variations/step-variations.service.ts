import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeText } from '../common/utils/text.util';
import { cardsImpact } from '../common/utils/impact.util';
import { CreateStepVariationDto } from './dto/create-step-variation.dto';
import { UpdateStepVariationDto } from './dto/update-step-variation.dto';
import { ListStepVariationsQueryDto } from './dto/list-step-variations-query.dto';

const omit = { normalizedName: true } as const;

@Injectable()
export class StepVariationsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(query: ListStepVariationsQueryDto) {
    return this.prisma.stepVariation.findMany({
      where: {
        ...(query.include_inactive
          ? {}
          : { active: true, stepTemplate: { active: true } }),
        ...(query.step_template_id
          ? { stepTemplateId: query.step_template_id }
          : {}),
      },
      orderBy: [{ stepTemplateId: 'asc' }, { id: 'asc' }],
      omit,
    });
  }

  async findOne(id: number) {
    const variation = await this.prisma.stepVariation.findUnique({
      where: { id },
      omit,
    });
    if (!variation) {
      throw new NotFoundException('Variação não encontrada.');
    }
    return variation;
  }

  async create(dto: CreateStepVariationDto) {
    const stepTemplate = await this.prisma.stepTemplate.findUnique({
      where: { id: dto.step_template_id },
    });
    if (!stepTemplate) {
      throw new NotFoundException('Etapa não encontrada.');
    }
    await this.ensureNameAvailable(stepTemplate.id, dto.name);
    return this.prisma.stepVariation.create({
      data: {
        stepTemplateId: stepTemplate.id,
        name: dto.name,
        normalizedName: normalizeText(dto.name),
      },
      omit,
    });
  }

  async update(id: number, dto: UpdateStepVariationDto) {
    const variation = await this.findOne(id);
    if (!dto.name) {
      return variation;
    }
    await this.ensureNameAvailable(variation.stepTemplateId, dto.name, id);
    return this.prisma.stepVariation.update({
      where: { id },
      data: { name: dto.name, normalizedName: normalizeText(dto.name) },
      omit,
    });
  }

  async setActive(id: number, active: boolean) {
    await this.findOne(id);
    return this.prisma.stepVariation.update({
      where: { id },
      data: { active },
      omit,
    });
  }

  async impact(id: number) {
    await this.findOne(id);
    return cardsImpact(this.prisma, { variationId: id });
  }

  async remove(id: number) {
    await this.findOne(id);
    const [, deleted] = await this.prisma.$transaction([
      this.prisma.productionCard.deleteMany({ where: { variationId: id } }),
      this.prisma.stepVariation.delete({ where: { id }, omit }),
    ]);
    return deleted;
  }

  private async ensureNameAvailable(
    stepTemplateId: number,
    name: string,
    ignoreId?: number,
  ) {
    const existing = await this.prisma.stepVariation.findUnique({
      where: {
        stepTemplateId_normalizedName: {
          stepTemplateId,
          normalizedName: normalizeText(name),
        },
      },
    });
    if (existing && existing.id !== ignoreId) {
      throw new ConflictException(
        `Esta etapa já tem a variação "${existing.name}"${existing.active ? '' : ' (inativa — basta reativá-la)'}.`,
      );
    }
  }
}
