import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeText } from '../common/utils/text.util';
import { cardsImpact } from '../common/utils/impact.util';
import { IncludeInactiveQueryDto } from '../common/dto/include-inactive-query.dto';
import { CreateStepTemplateDto } from './dto/create-step-template.dto';
import { UpdateStepTemplateDto } from './dto/update-step-template.dto';

const omit = { normalizedName: true } as const;

function withVariations(includeInactive = true) {
  return {
    variations: {
      where: includeInactive ? {} : { active: true },
      orderBy: { id: 'asc' as const },
      omit,
    },
  };
}

@Injectable()
export class StepTemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(createStepTemplateDto: CreateStepTemplateDto) {
    const { name, description } = createStepTemplateDto;
    await this.ensureNameAvailable(name);
    return this.prisma.stepTemplate.create({
      data: {
        name,
        description: description ?? null,
        normalizedName: normalizeText(name),
      },
      include: withVariations(),
      omit,
    });
  }

  findAll(query: IncludeInactiveQueryDto) {
    const includeInactive = query.include_inactive ?? false;
    return this.prisma.stepTemplate.findMany({
      where: includeInactive ? {} : { active: true },
      orderBy: { id: 'asc' },
      include: withVariations(includeInactive),
      omit,
    });
  }

  async findOne(id: number) {
    const stepTemplate = await this.prisma.stepTemplate.findUnique({
      where: { id },
      include: withVariations(),
      omit,
    });
    if (!stepTemplate) {
      throw new NotFoundException('Etapa não encontrada.');
    }
    return stepTemplate;
  }

  async update(id: number, updateStepTemplateDto: UpdateStepTemplateDto) {
    await this.findOne(id);
    const { name, description } = updateStepTemplateDto;
    if (name) {
      await this.ensureNameAvailable(name, id);
    }
    return this.prisma.stepTemplate.update({
      where: { id },
      data: {
        name: name ?? undefined,
        normalizedName: name ? normalizeText(name) : undefined,
        description,
      },
      include: withVariations(),
      omit,
    });
  }

  async setActive(id: number, active: boolean) {
    await this.findOne(id);
    return this.prisma.stepTemplate.update({
      where: { id },
      data: { active },
      include: withVariations(),
      omit,
    });
  }

  async impact(id: number) {
    await this.findOne(id);
    const variations = await this.prisma.stepVariation.count({
      where: { stepTemplateId: id },
    });
    return cardsImpact(this.prisma, { stepTemplateId: id }, variations);
  }

  async remove(id: number) {
    const stepTemplate = await this.findOne(id);
    const orderSteps = await this.prisma.step.count({
      where: { stepTemplateId: id },
    });
    if (orderSteps > 0) {
      throw new ConflictException(
        `A etapa "${stepTemplate.name}" está em ${orderSteps} ${orderSteps === 1 ? 'ordem' : 'ordens'} de produção e não pode ser excluída. Prefira desativá-la.`,
      );
    }
    const [, , deleted] = await this.prisma.$transaction([
      this.prisma.productionCard.deleteMany({ where: { stepTemplateId: id } }),
      this.prisma.stepVariation.deleteMany({ where: { stepTemplateId: id } }),
      this.prisma.stepTemplate.delete({ where: { id }, omit }),
    ]);
    return deleted;
  }

  private async ensureNameAvailable(name: string, ignoreId?: number) {
    const existing = await this.prisma.stepTemplate.findUnique({
      where: { normalizedName: normalizeText(name) },
    });
    if (existing && existing.id !== ignoreId) {
      throw new ConflictException(
        `Já existe uma etapa chamada "${existing.name}"${existing.active ? '' : ' (inativa — basta reativá-la)'}.`,
      );
    }
  }
}
