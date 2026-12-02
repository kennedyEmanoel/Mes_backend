import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { OperatorsService } from '../operators/operators.service';
import {
  ALL_BRANCHES_ROLES,
  CreateUserDto,
  UserRole,
} from './dto/create-user.dto';
import { RegisterUserDto } from './dto/register-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import {
  assertBranchAccess,
  branchScope,
} from '../auth/utils/branch-scope.util';
import { assertNotProtected } from './protected-accounts';

const SALT_ROUNDS = 10;
const REGISTRATION_NUMBER_LENGTH = 6;

/**
 * Hierarquia de contas: só o administrador cria, edita ou apaga administradores; diretores só
 * administrador e diretor. Os demais cargos ficam com quem tem acesso à filial do usuário.
 */
function assertCanHandleRole(currentUser: AuthenticatedUser, role: string) {
  if (role === 'admin' && currentUser.role !== 'admin') {
    throw new ForbiddenException(
      'Só um Administrador pode gerenciar contas de Administrador.',
    );
  }
  if (role === 'director' && !ALL_BRANCHES_ROLES.includes(currentUser.role)) {
    throw new ForbiddenException(
      'Só Administrador ou Diretor podem gerenciar contas de Diretor.',
    );
  }
}

// Usuários com cargo "operator" são as pessoas escaladas nos cartões de produção. Toda gravação
// de usuário atualiza, na mesma transação, o operador ligado a ele (OperatorsService.syncWithUser).
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly operators: OperatorsService,
  ) {}

  async create(createUserDto: CreateUserDto, currentUser: AuthenticatedUser) {
    const { branch_id, name, role, email, password } = createUserDto;

    assertCanHandleRole(currentUser, role);
    if (branch_id !== undefined) {
      assertBranchAccess(currentUser, branch_id);
    }

    if (branch_id) {
      await this.findBranchOrThrow(branch_id);
    }

    return this.createUserRecord({
      name,
      role,
      email,
      password,
      branchId: branch_id,
    });
  }

  async register(registerUserDto: RegisterUserDto) {
    const { name, email, password, branch_id } = registerUserDto;

    await this.findBranchOrThrow(branch_id);

    return this.createUserRecord({
      name,
      role: 'operator',
      email,
      password,
      branchId: branch_id,
    });
  }

  findAll(currentUser: AuthenticatedUser) {
    return this.prisma.user.findMany({
      where: branchScope(currentUser),
      include: { branch: true },
      omit: { password: true },
    });
  }

  async findOne(id: number, currentUser: AuthenticatedUser) {
    const user = await this.prisma.user.findFirst({
      where: { id, ...branchScope(currentUser) },
      include: { branch: true },
      omit: { password: true },
    });
    if (!user) {
      throw new NotFoundException(`User #${id} not found`);
    }
    return user;
  }

  async update(
    id: number,
    updateUserDto: UpdateUserDto,
    currentUser: AuthenticatedUser,
  ) {
    const target = await this.findOne(id, currentUser);
    const { branch_id, password, role, ...rest } = updateUserDto;

    assertNotProtected(target.email);
    assertCanHandleRole(currentUser, target.role);
    if (role) {
      assertCanHandleRole(currentUser, role);
    }
    if (branch_id !== undefined) {
      assertBranchAccess(currentUser, branch_id);
    }

    if (branch_id) {
      await this.findBranchOrThrow(branch_id);
    }
    const nextRole = (role ?? target.role) as UserRole;
    if (
      !ALL_BRANCHES_ROLES.includes(nextRole) &&
      !(branch_id ?? target.branchId)
    ) {
      throw new BadRequestException('Este cargo precisa de uma filial.');
    }

    const hashedPassword = password
      ? await bcrypt.hash(password, SALT_ROUNDS)
      : undefined;

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data: {
          ...rest,
          ...(role ? { role } : {}),
          ...(branch_id ? { branchId: branch_id } : {}),
          ...(hashedPassword ? { password: hashedPassword } : {}),
        },
        omit: { password: true },
      });
      await this.operators.syncWithUser(tx, user);
      return user;
    });
  }

  async remove(id: number, currentUser: AuthenticatedUser) {
    const target = await this.findOne(id, currentUser);
    assertNotProtected(target.email);
    assertCanHandleRole(currentUser, target.role);

    // Se ele for operador com lançamentos, o operador fica (inativo, sem vínculo) para o histórico
    // não se perder; sem lançamentos, é apagado junto (OperatorsService.releaseUser).
    return this.prisma.$transaction(async (tx) => {
      await this.operators.releaseUser(tx, id);
      return tx.user.delete({ where: { id }, omit: { password: true } });
    });
  }

  private async createUserRecord(data: {
    name: string;
    role: string;
    email: string;
    password: string;
    branchId?: number;
  }) {
    const hashedPassword = await bcrypt.hash(data.password, SALT_ROUNDS);
    const registrationNumber = await this.generateRegistrationNumber();

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: data.name,
          role: data.role,
          email: data.email,
          password: hashedPassword,
          registrationNumber,
          branchId: data.branchId,
        },
        omit: { password: true },
      });
      await this.operators.syncWithUser(tx, user);
      return user;
    });
  }

  private async findBranchOrThrow(branchId: number) {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
    });
    if (!branch) {
      throw new NotFoundException(`Branch #${branchId} not found`);
    }
    return branch;
  }

  private async generateRegistrationNumber(): Promise<string> {
    let candidate: string;
    let exists: boolean;

    do {
      candidate = randomBytes(REGISTRATION_NUMBER_LENGTH)
        .toString('hex')
        .slice(0, REGISTRATION_NUMBER_LENGTH)
        .toUpperCase();
      exists = Boolean(
        await this.prisma.user.findUnique({
          where: { registrationNumber: candidate },
        }),
      );
    } while (exists);

    return candidate;
  }
}
