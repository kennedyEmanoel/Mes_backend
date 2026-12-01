import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { canAccessBranch } from '../auth/utils/branch-scope.util';
import { normalizeText } from '../common/utils/text.util';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';

const select = { id: true, name: true } as const;

function plural(count: number, singular: string, pluralForm: string) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

@Injectable()
export class BranchesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Todas as filiais (só id e nome): usada inclusive pelo autocadastro, antes do login. */
  findAll() {
    return this.prisma.branch.findMany({ select, orderBy: { name: 'asc' } });
  }

  /** As filiais que o usuário logado pode ver e alterar. */
  findMine(currentUser: AuthenticatedUser) {
    return this.prisma.branch.findMany({
      where:
        currentUser.branchIds === null
          ? {}
          : { id: { in: currentUser.branchIds } },
      select,
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: number, currentUser: AuthenticatedUser) {
    const branch = await this.prisma.branch.findUnique({
      where: { id },
      select,
    });
    if (!branch || !canAccessBranch(currentUser, id)) {
      throw new NotFoundException('Filial não encontrada.');
    }
    return branch;
  }

  /** Quem cria fica registrado: o gerente passa a cuidar da filial que criou. */
  async create(dto: CreateBranchDto, currentUser: AuthenticatedUser) {
    await this.ensureNameAvailable(dto.name);
    return this.prisma.branch.create({
      data: { name: dto.name, createdById: currentUser.userId },
      select,
    });
  }

  async update(
    id: number,
    dto: UpdateBranchDto,
    currentUser: AuthenticatedUser,
  ) {
    await this.findOne(id, currentUser);
    await this.ensureNameAvailable(dto.name, id);
    return this.prisma.branch.update({
      where: { id },
      data: { name: dto.name },
      select,
    });
  }

  /**
   * Só exclui filial vazia: sem usuários, ordens nem cartões. Apagar com eles deixaria usuários
   * sem filial (a relação limpa o campo) ou falharia no banco. Operadores não entram na conta:
   * todo operador ou é de um usuário (contado em usuários) ou tem lançamentos (contados nos
   * cartões); os que sobram não têm histórico nenhum e são apagados junto com a filial.
   */
  async remove(id: number, currentUser: AuthenticatedUser) {
    const branch = await this.findOne(id, currentUser);
    const where = { branchId: id };
    const [users, orders, cards] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.productionOrder.count({ where }),
      this.prisma.productionCard.count({ where }),
    ]);
    const inUse = [
      users && plural(users, 'usuário', 'usuários'),
      orders && plural(orders, 'ordem de produção', 'ordens de produção'),
      cards && plural(cards, 'cartão de produção', 'cartões de produção'),
    ].filter(Boolean);
    if (inUse.length > 0) {
      throw new ConflictException(
        `A filial "${branch.name}" não pode ser excluída: ela tem ${inUse.join(', ')}.`,
      );
    }
    const [, deleted] = await this.prisma.$transaction([
      this.prisma.operator.deleteMany({
        where: { branchId: id, userId: null, cardOperators: { none: {} } },
      }),
      this.prisma.branch.delete({ where: { id }, select }),
    ]);
    return deleted;
  }

  /** Recusa nome repetido ignorando maiúsculas, acentos e espaços ("filial 1" = "Filial 1"). */
  private async ensureNameAvailable(name: string, ignoreId?: number) {
    const normalized = normalizeText(name);
    const branches = await this.prisma.branch.findMany({ select });
    const existing = branches.find(
      (branch) =>
        branch.id !== ignoreId && normalizeText(branch.name) === normalized,
    );
    if (existing) {
      throw new ConflictException(`Já existe a filial "${existing.name}".`);
    }
  }
}
