import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { branchScope } from '../auth/utils/branch-scope.util';
import { cleanText } from '../common/utils/text.util';
import { ListOperatorsQueryDto } from './dto/list-operators-query.dto';

/** O que do usuário decide se ele tem um operador e como esse operador aparece. */
export interface OperatorSource {
  id: number;
  name: string;
  role: string;
  branchId: number | null;
}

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
    });
  }

  async findOne(id: number, currentUser: AuthenticatedUser) {
    const operator = await this.prisma.operator.findFirst({
      where: { id, ...branchScope(currentUser) },
    });
    if (!operator) {
      throw new NotFoundException('Operador não encontrado.');
    }
    return operator;
  }

  /**
   * Mantém o operador do usuário em dia. Usuário com cargo `operator` e filial tem um operador
   * ativo, com o mesmo nome (em maiúsculas) e a mesma filial. Em qualquer outro caso o operador
   * dele fica inativo, sem ser apagado, para o histórico de produção continuar de pé.
   * Recebe o cliente da transação do UsersService: usuário e operador são gravados juntos.
   */
  async syncWithUser(db: Prisma.TransactionClient, user: OperatorSource) {
    if (user.role !== 'operator' || user.branchId === null) {
      await this.deactivateForUser(db, user.id);
      return;
    }
    const data = {
      name: cleanText(user.name).toUpperCase(),
      branchId: user.branchId,
      active: true,
    };
    await db.operator.upsert({
      where: { userId: user.id },
      create: { ...data, userId: user.id },
      update: data,
    });
  }

  /** Tira o operador do usuário dos cartões e filtros, mantendo o histórico dele. */
  async deactivateForUser(db: Prisma.TransactionClient, userId: number) {
    await db.operator.updateMany({
      where: { userId },
      data: { active: false },
    });
  }

  /**
   * O usuário vai ser apagado. Com lançamentos de produção, o operador fica (inativo; o vínculo
   * some pelo onDelete: SetNull) para o histórico continuar de pé. Sem nenhum, não há o que
   * preservar: apagar evita um operador "fantasma" que ninguém vê e que travaria excluir a filial.
   */
  async releaseUser(db: Prisma.TransactionClient, userId: number) {
    await db.operator.deleteMany({
      where: { userId, cardOperators: { none: {} } },
    });
    await this.deactivateForUser(db, userId);
  }
}
