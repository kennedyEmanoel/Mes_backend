import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PrismaService } from '../../src/prisma/prisma.service';

export interface TestUser {
  role: 'admin' | 'manager' | 'analyst' | 'operator';
  branchId: number | null;
}

export const ADMIN: TestUser = { role: 'admin', branchId: 1 };

export async function createTestApp() {
  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleFixture.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

/** Cliente HTTP autenticado com um JWT assinado no próprio teste (sem passar pelo login). */
export function apiClient(app: INestApplication<App>) {
  const jwt = new JwtService({ secret: process.env.JWT_SECRET });
  return (user: TestUser = ADMIN) => {
    const auth = `Bearer ${jwt.sign({ sub: 1, registrationNumber: 'TESTE', ...user })}`;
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

export function expectError(res: Response, status: number, pattern: RegExp) {
  const body = res.body as { message: string | string[] };
  const message = Array.isArray(body.message)
    ? body.message.join(' | ')
    : body.message;
  expect(res.status).toBe(status);
  expect(message).toMatch(pattern);
}
