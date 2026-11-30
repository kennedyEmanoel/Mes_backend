import { ForbiddenException } from '@nestjs/common';
import { AuthenticatedUser } from '../decorators/current-user.decorator';

// Todas as regras de "quem vê qual filial" passam por aqui, a partir de `user.branchIds`
// (null = todas as filiais: diretor e administrador).

const OTHER_BRANCH_MESSAGE =
  'Você só pode acessar dados da sua filial (ou das filiais que você criou).';

/** O usuário pode ver e alterar dados desta filial? */
export function canAccessBranch(
  user: AuthenticatedUser,
  branchId: number | null,
): boolean {
  return (
    user.branchIds === null ||
    (branchId !== null && user.branchIds.includes(branchId))
  );
}

export function assertBranchAccess(
  user: AuthenticatedUser,
  branchId: number | null,
) {
  if (!canAccessBranch(user, branchId)) {
    throw new ForbiddenException(OTHER_BRANCH_MESSAGE);
  }
}

/** Filial efetiva de uma consulta ou lançamento. `null` só para quem vê todas e não filtrou (todas). */
export function requestedBranchId(
  user: AuthenticatedUser,
  requested?: number,
): number | null {
  if (user.branchIds === null) {
    return requested ?? user.branchId;
  }
  if (requested !== undefined) {
    assertBranchAccess(user, requested);
    return requested;
  }
  const own = user.branchId ?? user.branchIds[0];
  if (own === undefined) {
    throw new ForbiddenException(
      'Seu usuário não está vinculado a uma filial.',
    );
  }
  return own;
}

export function branchScope(
  user: AuthenticatedUser,
): { branchId: { in: number[] } } | Record<string, never> {
  return user.branchIds === null ? {} : { branchId: { in: user.branchIds } };
}

export function productionOrderBranchScope(
  user: AuthenticatedUser,
): { productionOrder: { branchId: { in: number[] } } } | Record<string, never> {
  return user.branchIds === null
    ? {}
    : { productionOrder: { branchId: { in: user.branchIds } } };
}
