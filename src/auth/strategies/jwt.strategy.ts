import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { ALL_BRANCHES_ROLES, UserRole } from '../../users/dto/create-user.dto';
import { AuthenticatedUser } from '../decorators/current-user.decorator';

interface JwtPayload {
  sub: number;
  registrationNumber: string;
  role: string;
  branchId: number | null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET,
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    const role = payload.role as UserRole;
    return {
      userId: payload.sub,
      registrationNumber: payload.registrationNumber,
      role,
      branchId: payload.branchId,
      branchIds: await this.accessibleBranchIds(
        payload.sub,
        role,
        payload.branchId,
      ),
    };
  }

  /**
   * Diretor e administrador: todas (`null`). Gerente: a própria filial e as que ele criou,
   * consultadas a cada requisição para uma filial recém-criada valer na hora (o JWT só seria
   * atualizado no próximo refresh). Demais cargos: só a própria.
   */
  private async accessibleBranchIds(
    userId: number,
    role: UserRole,
    branchId: number | null,
  ): Promise<number[] | null> {
    if (ALL_BRANCHES_ROLES.includes(role)) {
      return null;
    }
    const own = branchId === null ? [] : [branchId];
    if (role !== 'manager') {
      return own;
    }
    const created = await this.prisma.branch.findMany({
      where: { createdById: userId },
      select: { id: true },
    });
    return [...new Set([...own, ...created.map((branch) => branch.id)])];
  }
}
