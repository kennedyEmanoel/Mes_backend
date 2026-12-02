import { ForbiddenException } from '@nestjs/common';

/**
 * Contas protegidas (PROTECTED_USER_EMAILS, separadas por vírgula): ninguém edita nem apaga,
 * nem um administrador. Existe para a demonstração pública, em que todo visitante entra como
 * administrador pela mesma conta: sem a trava, um visitante apagaria (ou trocaria a senha de)
 * a conta de visitante ou a do dono e tiraria o acesso de todos até o próximo reset.
 * Lida a cada chamada (não no carregamento do módulo) para os testes poderem trocar o valor.
 */
export function protectedEmails(): string[] {
  return (process.env.PROTECTED_USER_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function assertNotProtected(email: string) {
  if (protectedEmails().includes(email.trim().toLowerCase())) {
    throw new ForbiddenException(
      'Esta conta é protegida na demonstração e não pode ser editada nem excluída.',
    );
  }
}
