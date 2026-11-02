import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { branchScope } from '../auth/utils/branch-scope.util';
import { normalizeText } from '../common/utils/text.util';
import { DeleteImpact } from '../common/utils/impact.util';
import { CreateOperatorDto } from './dto/create-operator.dto';
import { UpdateOperatorDto } from './dto/update-operator.dto';
import { ListOperatorsQueryDto } from './dto/list-operators-query.dto';

const omit = { normalizedName: true } as const;

@Injectable()
export class OperatorsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(query: ListOperatorsQueryDto, currentUser: AuthenticatedUser) {
    return this.prisma.operator.findMany({
      where: {
        ...(query.include_inactive ? {} : { active: true }),
        ...(query.branch_id ? { branchId: query.branch_id } : {}),
        ...branchScope(currentUser),
      },
      orderBy: { name: 'asc' },
      omit,
    });
  }

  async findOne(id: number, currentUser: AuthenticatedUser) {
    const operator = await this.prisma.operator.findFirst({
      where: { id, ...branchScope(currentUser) },
      omit,
    });
    if (!operator) {
      throw new NotFoundException('Operador não encontrado.');
    }
    return operator;
  }

  async create(dto: CreateOperatorDto, currentUser: AuthenticatedUser) {
    const branchId = dto.branch_id ?? currentUser.branchId;
    if (branchId === null) {
      throw new BadRequestException('Informe a filial do operador.');
    }
    if (currentUser.role !== 'admin' && branchId !== currentUser.branchId) {
      throw new ForbiddenException(
        'Você só pode cadastrar operadores na sua filial.',
      );
    }
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
    });
    if (!branch) {
      throw new NotFoundException('Filial não encontrada.');
    }

    const name = dto.name.toUpperCase();
    await this.ensureNameAvailable(branchId, name);
    return this.prisma.operator.create({
      data: { name, normalizedName: normalizeText(name), branchId },
      omit,
    });
  }

  async update(
    id: number,
    dto: UpdateOperatorDto,
    currentUser: AuthenticatedUser,
  ) {
    const operator = await this.findOne(id, currentUser);
    if (dto.name === undefined) {
      return operator;
    }
    const name = dto.name.toUpperCase();
    await this.ensureNameAvailable(operator.branchId, name, id);
    return this.prisma.operator.update({
      where: { id },
      data: { name, normalizedName: normalizeText(name) },
      omit,
    });
  }

  async setActive(id: number, active: boolean, currentUser: AuthenticatedUser) {
    await this.findOne(id, currentUser);
    return this.prisma.operator.update({
      where: { id },
      data: { active },
      omit,
    });
  }

  async impact(
    id: number,
    currentUser: AuthenticatedUser,
  ): Promise<DeleteImpact> {
    await this.findOne(id, currentUser);
    const [cardOperators, hourlyRecords] = await Promise.all([
      this.prisma.cardOperator.count({ where: { operatorId: id } }),
      this.prisma.hourlyRecord.count({
        where: { cardOperator: { operatorId: id } },
      }),
    ]);
    return { cards: 0, cardOperators, hourlyRecords, variations: 0 };
  }

  async remove(id: number, currentUser: AuthenticatedUser) {
    await this.findOne(id, currentUser);
    const [, operator] = await this.prisma.$transaction([
      this.prisma.cardOperator.deleteMany({ where: { operatorId: id } }),
      this.prisma.operator.delete({ where: { id }, omit }),
    ]);
    return operator;
  }

  private async ensureNameAvailable(
    branchId: number,
    name: string,
    ignoreId?: number,
  ) {
    const existing = await this.prisma.operator.findUnique({
      where: {
        branchId_normalizedName: {
          branchId,
          normalizedName: normalizeText(name),
        },
      },
    });
    if (existing && existing.id !== ignoreId) {
      throw new ConflictException(
        `Já existe um operador chamado "${existing.name}"${existing.active ? '' : ' (inativo — basta reativá-lo)'}.`,
      );
    }
  }
}
