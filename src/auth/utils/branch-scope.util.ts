import { ForbiddenException } from '@nestjs/common';
import { AuthenticatedUser } from '../decorators/current-user.decorator';

/** Filial efetiva de uma consulta ou lançamento. `null` só para admin sem filial e sem filtro (todas). */
export function requestedBranchId(
  user: AuthenticatedUser,
  requested?: number,
): number | null {
  if (user.role === 'admin') {
    return requested ?? user.branchId;
  }
  if (user.branchId === null) {
    throw new ForbiddenException(
      'Seu usuário não está vinculado a uma filial.',
    );
  }
  if (requested !== undefined && requested !== user.branchId) {
    throw new ForbiddenException('Você só pode acessar dados da sua filial.');
  }
  return user.branchId;
}

export function branchScope(
  user: AuthenticatedUser,
): { branchId: number } | Record<string, never> {
  if (user.role === 'admin') {
    return {};
  }
  return { branchId: user.branchId };
}

export function productionOrderBranchScope(
  user: AuthenticatedUser,
): { productionOrder: { branchId: number } } | Record<string, never> {
  if (user.role === 'admin') {
    return {};
  }
  return { productionOrder: { branchId: user.branchId } };
}
