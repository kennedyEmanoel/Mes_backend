import {
  ArgumentsHost,
  Catch,
  ConflictException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '@prisma/client';

const MAPPED_ERRORS: Record<string, () => HttpException> = {
  P2002: () => new ConflictException('Já existe um cadastro com esses dados.'),
  P2003: () =>
    new ConflictException(
      'Não foi possível concluir: o cadastro está ligado a outros registros.',
    ),
  P2025: () => new NotFoundException('Registro não encontrado.'),
};

export function isUniqueViolation(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends BaseExceptionFilter {
  catch(exception: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const mapped = MAPPED_ERRORS[exception.code];
    super.catch(mapped ? mapped() : exception, host);
  }
}
