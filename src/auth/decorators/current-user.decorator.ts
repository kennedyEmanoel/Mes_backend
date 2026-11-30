import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { UserRole } from '../../users/dto/create-user.dto';

export interface AuthenticatedUser {
  userId: number;
  registrationNumber: string;
  role: UserRole;
  /** Filial do próprio usuário (a do cadastro dele). */
  branchId: number | null;
  /**
   * Filiais que ele pode ver e alterar: `null` = todas (diretor e administrador). Para o gerente,
   * a própria e as que ele criou; para os demais cargos, só a própria. Calculado em JwtStrategy.
   */
  branchIds: number[] | null;
}

interface RequestWithUser {
  user: AuthenticatedUser;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();
    return request.user;
  },
);
