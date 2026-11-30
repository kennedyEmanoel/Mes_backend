import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getOptionsToken } from '@nestjs/throttler';
import request, { Response } from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PrismaService } from '../../src/prisma/prisma.service';

export interface TestUser {
  role: 'admin' | 'director' | 'manager' | 'analyst' | 'operator';
  branchId: number | null;
  /** Id do usuário no token (padrão 1). Precisa existir quando a ação grava quem a fez. */
  id?: number;
}

export const ADMIN: TestUser = { role: 'admin', branchId: 1 };

export async function createTestApp() {
  // O limite de requisições por IP (20/min) é da produção; aqui todas as chamadas saem do mesmo
  // processo, e os testes de regras de negócio estourariam o limite.
  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(getOptionsToken())
    .useValue({ throttlers: [{ ttl: 60000, limit: 20 }], skipIf: () => true })
    .compile();
  const app = moduleFixture.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

/** Cliente HTTP autenticado com um JWT assinado no próprio teste (sem passar pelo login). */
export function apiClient(app: INestApplication<App>) {
  const jwt = new JwtService({ secret: process.env.JWT_SECRET });
  return (user: TestUser = ADMIN) => {
    const token = jwt.sign({
      sub: user.id ?? 1,
      registrationNumber: 'TESTE',
      role: user.role,
      branchId: user.branchId,
    });
    const auth = `Bearer ${token}`;
    const server = app.getHttpServer();
    return {
      get: (url: string) => request(server).get(url).set('Authorization', auth),
      post: (url: string, body: object) =>
        request(server).post(url).set('Authorization', auth).send(body),
      put: (url: string, body: object) =>
        request(server).put(url).set('Authorization', auth).send(body),
      patch: (url: string, body: object) =>
        request(server).patch(url).set('Authorization', auth).send(body),
      delete: (url: string) =>
        request(server).delete(url).set('Authorization', auth),
    };
  };
}

export type ApiClient = ReturnType<typeof apiClient>;

export interface OperatorBody {
  id: number;
  name: string;
  active: boolean;
  branchId: number;
  userId: number | null;
}

let operatorUsers = 0;

/**
 * Operadores do controle de produção vêm dos usuários com cargo "operator": cria o usuário pela
 * API, como a tela Admin faz, e devolve o operador que o sistema ligou a ele.
 */
export async function createOperatorUser(
  api: ApiClient,
  name: string,
  branchId = 1,
): Promise<OperatorBody> {
  operatorUsers += 1;
  const res = await api().post('/users', {
    name,
    role: 'operator',
    email: `operador${operatorUsers}@teste.local`,
    password: 'segredo123',
    branch_id: branchId,
  });
  expect(res.status).toBe(201);
  const userId = (res.body as { id: number }).id;
  const list = await api().get(
    `/operators?include_inactive=true&branch_id=${branchId}`,
  );
  const operator = (list.body as OperatorBody[]).find(
    (o) => o.userId === userId,
  );
  if (!operator) {
    throw new Error(`O operador do usuário "${name}" não foi criado.`);
  }
  return operator;
}

/** Tira o operador da produção do jeito que o sistema faz: mudando o cargo do usuário dele. */
export async function deactivateOperator(
  api: ApiClient,
  operator: OperatorBody,
) {
  const res = await api().patch(`/users/${operator.userId}`, {
    role: 'analyst',
  });
  expect(res.status).toBe(200);
}

export function expectError(res: Response, status: number, pattern: RegExp) {
  const body = res.body as { message: string | string[] };
  const message = Array.isArray(body.message)
    ? body.message.join(' | ')
    : body.message;
  expect(res.status).toBe(status);
  expect(message).toMatch(pattern);
}
