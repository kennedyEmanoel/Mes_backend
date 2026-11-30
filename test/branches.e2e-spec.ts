import { INestApplication } from '@nestjs/common';
import request, { Response } from 'supertest';
import { App } from 'supertest/types';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './utils/test-db';
import {
  apiClient,
  createOperatorUser,
  createTestApp,
  expectError,
  TestUser,
} from './utils/test-app';

interface BranchBody {
  id: number;
  name: string;
}

// resetDatabase cria as filiais "Matriz" (id 1) e "Filial 2" (id 2).
describe('Filiais e cargos (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let api: ReturnType<typeof apiClient>;

  let admin: TestUser;
  let director: TestUser;
  let manager: TestUser;
  let manager2: TestUser;
  let analyst: TestUser;

  /** Usuário real no banco: criar filial grava quem criou, então o id do token precisa existir. */
  async function person(
    name: string,
    role: TestUser['role'],
    branchId: number | null,
  ): Promise<TestUser> {
    const user = await prisma.user.create({
      data: {
        name,
        role,
        branchId,
        email: `${name}@teste.local`,
        password: 'x',
        registrationNumber: name.toUpperCase(),
      },
    });
    return { id: user.id, role, branchId };
  }

  const names = (res: Response) =>
    (res.body as { name: string }[]).map((x) => x.name);
  const publicList = () => request(app.getHttpServer()).get('/branches');
  const createBranch = (user: TestUser, name: string) =>
    api(user).post('/branches', { name });
  async function newBranch(user: TestUser, name: string) {
    const res = await createBranch(user, name);
    expect(res.status).toBe(201);
    return res.body as BranchBody;
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    api = apiClient(app);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    admin = await person('admin', 'admin', null);
    director = await person('diretor', 'director', null);
    manager = await person('gerente', 'manager', 1);
    manager2 = await person('gerente2', 'manager', 2);
    analyst = await person('analista', 'analyst', 1);
  });

  afterAll(() => app.close());

  describe('cadastro de filiais', () => {
    it('a lista é pública (o autocadastro precisa dela), só id e nome, em ordem alfabética', async () => {
      const res = await publicList();
      expect(res.status).toBe(200);
      expect(res.body).toEqual([
        { id: 2, name: 'Filial 2' },
        { id: 1, name: 'Matriz' },
      ]);
    });

    it('gerente, diretor e administrador criam; analista e operador não', async () => {
      await newBranch(manager, 'Curitiba');
      await newBranch(director, 'Recife');
      await newBranch(admin, 'Manaus');
      expect((await createBranch(analyst, 'X')).status).toBe(403);
      expect(
        (await createBranch({ role: 'operator', branchId: 1 }, 'Y')).status,
      ).toBe(403);
      expect(names(await publicList())).toEqual([
        'Curitiba',
        'Filial 2',
        'Manaus',
        'Matriz',
        'Recife',
      ]);
    });

    it('limpa o nome e recusa nome repetido ignorando maiúsculas e acentos', async () => {
      expect(await newBranch(admin, '  São   Paulo ')).toMatchObject({
        name: 'São Paulo',
      });
      expectError(
        await createBranch(admin, 'sao paulo'),
        409,
        /Já existe a filial "São Paulo"/,
      );
      expectError(await createBranch(admin, '   '), 400, /Nome é obrigatório/);
      expectError(
        await createBranch(admin, 'A'.repeat(61)),
        400,
        /no máximo 60/,
      );
    });

    it('renomeia, aceitando o próprio nome mas não o de outra filial', async () => {
      const rename = (id: number, name: string) =>
        api(admin).patch(`/branches/${id}`, { name });

      expect((await rename(1, 'MATRIZ')).body).toEqual({
        id: 1,
        name: 'MATRIZ',
      });
      expectError(await rename(1, 'filial 2'), 409, /Já existe a filial/);
      expectError(await rename(9999, 'X'), 404, /Filial não encontrada/);
    });

    it('só exclui filial vazia, dizendo o que existe nela', async () => {
      const vazia = await newBranch(admin, 'Vazia');
      await createOperatorUser(api, 'Ana', 1);

      expectError(
        await api(admin).delete('/branches/1'),
        409,
        /A filial "Matriz" não pode ser excluída: ela tem 3 usuários\./,
      );
      expect((await api(admin).delete(`/branches/${vazia.id}`)).status).toBe(
        200,
      );
      expect(names(await publicList())).toEqual(['Filial 2', 'Matriz']);
    });

    it('operador antigo sem lançamentos (de usuário já apagado) não impede excluir a filial', async () => {
      const filial = await newBranch(admin, 'Antiga');
      const fantasma = await prisma.operator.create({
        data: { name: 'FANTASMA', branchId: filial.id, active: false },
      });

      expect((await api(admin).delete(`/branches/${filial.id}`)).status).toBe(
        200,
      );
      expect(
        await prisma.operator.findUnique({ where: { id: fantasma.id } }),
      ).toBeNull();
    });
  });

  describe('gerente cuida da própria filial e das que criou', () => {
    it('em "minhas filiais" o gerente vê só as dele; diretor e administrador veem todas', async () => {
      await newBranch(manager, 'Curitiba');
      await newBranch(manager2, 'Recife');

      expect(names(await api(manager).get('/branches/mine'))).toEqual([
        'Curitiba',
        'Matriz',
      ]);
      expect(names(await api(analyst).get('/branches/mine'))).toEqual([
        'Matriz',
      ]);
      expect(names(await api(director).get('/branches/mine'))).toEqual([
        'Curitiba',
        'Filial 2',
        'Matriz',
        'Recife',
      ]);
    });

    it('cadastra usuários e abre cartões na filial que criou, mas não na de outro gerente', async () => {
      const curitiba = await newBranch(manager, 'Curitiba');
      const novoUsuario = (branch_id: number, email: string) => ({
        name: 'Op',
        role: 'operator',
        email,
        password: 'segredo123',
        branch_id,
      });

      expect(
        (await api(manager).post('/users', novoUsuario(curitiba.id, 'a@t.co')))
          .status,
      ).toBe(201);
      expectError(
        await api(manager2).post('/users', novoUsuario(curitiba.id, 'b@t.co')),
        403,
        /sua filial/,
      );

      const produto = (
        await api(admin).post('/products', { sku: 'S', commercial_name: 'P' })
      ).body as { id: number };
      const abrir = (user: TestUser) =>
        api(user).post('/production-cards', {
          date: '2026-10-05',
          product_id: produto.id,
          step_template_id: 1,
          default_hourly_target: 40,
          branch_id: curitiba.id,
        });
      const aberto = await abrir(manager);
      expect(aberto.status).toBe(201);
      expect(aberto.body).toMatchObject({ card: { branchId: curitiba.id } });
      expectError(await abrir(manager2), 403, /sua filial/);
    });

    it('renomeia e exclui a filial que criou, mas não a de outro gerente', async () => {
      const curitiba = await newBranch(manager, 'Curitiba');

      expectError(
        await api(manager2).patch(`/branches/${curitiba.id}`, { name: 'X' }),
        404,
        /Filial não encontrada/,
      );
      expect(
        (await api(manager).patch(`/branches/${curitiba.id}`, { name: 'CWB' }))
          .body,
      ).toEqual({ id: curitiba.id, name: 'CWB' });
      expect(
        (await api(manager).delete(`/branches/${curitiba.id}`)).status,
      ).toBe(200);
    });
  });

  describe('cargo Diretor', () => {
    const conta = (role: string, email: string) => ({
      name: role,
      role,
      email,
      password: 'segredo123',
    });

    it('não precisa de filial e só administrador ou diretor criam contas de diretor', async () => {
      expectError(
        await api(manager).post('/users', conta('director', 'd1@t.co')),
        403,
        /contas de Diretor/,
      );
      expect(
        (await api(director).post('/users', conta('director', 'd2@t.co')))
          .status,
      ).toBe(201);
    });

    it('não gerencia contas de administrador', async () => {
      expectError(
        await api(director).post('/users', conta('admin', 'a1@t.co')),
        403,
        /contas de Administrador/,
      );
      expectError(
        await api(director).delete(`/users/${admin.id}`),
        403,
        /contas de Administrador/,
      );
    });

    it('vê e lança em todas as filiais', async () => {
      const produto = (
        await api(admin).post('/products', { sku: 'S', commercial_name: 'P' })
      ).body as { id: number };
      const res = await api(director).post('/production-cards', {
        date: '2026-10-05',
        product_id: produto.id,
        step_template_id: 1,
        default_hourly_target: 40,
        branch_id: 2,
      });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ card: { branchId: 2 } });
    });
  });
});
