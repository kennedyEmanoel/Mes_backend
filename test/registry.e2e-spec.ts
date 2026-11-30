import { INestApplication } from '@nestjs/common';
import request, { Response } from 'supertest';
import { App } from 'supertest/types';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './utils/test-db';
import {
  apiClient,
  createOperatorUser,
  createTestApp,
  deactivateOperator,
  expectError,
  OperatorBody,
  TestUser,
} from './utils/test-app';

interface Named {
  id: number;
  name: string;
}
interface StepTemplateBody extends Named {
  variations: Named[];
}

describe('Cadastros (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let api: ReturnType<typeof apiClient>;

  async function created<T = Named>(res: Promise<Response> | Response) {
    const response = await res;
    expect(response.status).toBe(201);
    return response.body as T;
  }

  const names = (res: Response) => (res.body as Named[]).map((x) => x.name);

  async function stepTemplates(includeInactive = false) {
    const res = await api().get(
      `/step-templates${includeInactive ? '?include_inactive=true' : ''}`,
    );
    return res.body as StepTemplateBody[];
  }

  async function stepNamed(name: string) {
    return (await stepTemplates(true)).find((s) => s.name === name);
  }

  function card(
    productId: number,
    stepTemplateId: number,
    date = '2026-10-01',
    variationId: number | null = null,
  ) {
    return prisma.productionCard.create({
      data: {
        branchId: 1,
        date: new Date(`${date}T00:00:00Z`),
        productId,
        stepTemplateId,
        variationId,
      },
    });
  }

  async function assignWithRecord(cardId: number, operatorId: number) {
    const assignment = await prisma.cardOperator.create({
      data: { cardId, operatorId, orderIndex: 1 },
    });
    await prisma.hourlyRecord.create({
      data: {
        cardOperatorId: assignment.id,
        timeSlot: '07:12 - 08:00',
        target: 40,
        produced: 30,
      },
    });
    return assignment;
  }

  const newProduct = (commercial_name: string, extra: object = {}) =>
    created<{ id: number }>(
      api().post('/products', { sku: 'SKU', commercial_name, ...extra }),
    );
  const newOperator = (name: string) => createOperatorUser(api, name);

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    api = apiClient(app);
  });

  beforeEach(() => resetDatabase(prisma));

  afterAll(() => app.close());

  describe('operadores (vêm dos usuários com cargo operador)', () => {
    const newUser = (name: string, role: string, branchId: number | null = 1) =>
      created<{ id: number }>(
        api().post('/users', {
          name,
          role,
          email: `${name.toLowerCase().replace(/\W/g, '')}@teste.local`,
          password: 'segredo123',
          ...(branchId === null ? {} : { branch_id: branchId }),
        }),
      );
    const allOperators = async () =>
      (await api().get('/operators?include_inactive=true'))
        .body as OperatorBody[];

    it('criar usuário com cargo operador cria o operador da filial, com o nome em maiúsculas', async () => {
      const user = await newUser('  Maria   da Silva ', 'operator', 2);
      expect(await allOperators()).toEqual([
        expect.objectContaining({
          name: 'MARIA DA SILVA',
          branchId: 2,
          active: true,
          userId: user.id,
        }),
      ]);
    });

    it('o autocadastro (cargo operador) também gera o operador', async () => {
      const res = await request(app.getHttpServer())
        .post('/users/register')
        .send({
          name: 'Rita',
          email: 'rita@teste.local',
          password: 'segredo123',
          branch_id: 1,
        });
      expect(res.status).toBe(201);
      expect(names(await api().get('/operators'))).toEqual(['RITA']);
    });

    it('usuários de outros cargos não viram operadores', async () => {
      await newUser('Gestor', 'manager');
      await newUser('Analista', 'analyst');
      await newUser('Chefe', 'admin', null);
      expect(await allOperators()).toEqual([]);
    });

    it('editar nome e filial do usuário atualiza o mesmo operador', async () => {
      const op = await createOperatorUser(api, 'Ana');
      await api().patch(`/users/${op.userId}`, {
        name: 'Ana Paula',
        branch_id: 2,
      });
      expect(await allOperators()).toEqual([
        expect.objectContaining({
          id: op.id,
          name: 'ANA PAULA',
          branchId: 2,
          active: true,
        }),
      ]);
    });

    it('mudar o cargo tira o operador das listas; voltar a operador reativa o mesmo registro', async () => {
      const op = await createOperatorUser(api, 'Beto');

      await deactivateOperator(api, op);
      expect(names(await api().get('/operators'))).toEqual([]);
      expect(await allOperators()).toEqual([
        expect.objectContaining({ id: op.id, active: false }),
      ]);

      await api().patch(`/users/${op.userId}`, { role: 'operator' });
      expect(await allOperators()).toEqual([
        expect.objectContaining({ id: op.id, active: true }),
      ]);
    });

    it('apagar usuário sem lançamentos apaga o operador junto (nada a preservar)', async () => {
      const op = await createOperatorUser(api, 'Davi');

      expect((await api().delete(`/users/${op.userId}`)).status).toBe(200);

      expect(await allOperators()).toEqual([]);
    });

    it('apagar o usuário com lançamentos mantém o operador (inativo, sem vínculo) e o histórico dele', async () => {
      const op = await createOperatorUser(api, 'Caio');
      const prod = await newProduct('P');
      const f = await card(prod.id, 1);
      await assignWithRecord(f.id, op.id);

      expect((await api().delete(`/users/${op.userId}`)).status).toBe(200);

      expect(await allOperators()).toEqual([
        expect.objectContaining({
          id: op.id,
          name: 'CAIO',
          active: false,
          userId: null,
        }),
      ]);
      expect(await prisma.hourlyRecord.count()).toBe(1);
    });

    it('cargo operador exige filial', async () => {
      const semFilial = await api().post('/users', {
        name: 'Sem Filial',
        role: 'operator',
        email: 'semfilial@teste.local',
        password: 'segredo123',
      });
      expect(semFilial.status).toBe(400);

      const chefe = await newUser('Chefe', 'admin', null);
      expectError(
        await api().patch(`/users/${chefe.id}`, { role: 'operator' }),
        400,
        /precisa de uma filial/,
      );
      expect(await allOperators()).toEqual([]);
    });

    it('aceita pessoas com o mesmo nome na mesma filial (quem identifica é o usuário)', async () => {
      await createOperatorUser(api, 'João');
      await createOperatorUser(api, 'joão');
      expect(names(await api().get('/operators'))).toEqual(['JOÃO', 'JOÃO']);
    });

    it('lista só os ativos por padrão, em ordem alfabética', async () => {
      await createOperatorUser(api, 'Zélia');
      const beto = await createOperatorUser(api, 'Beto');
      await createOperatorUser(api, 'Ágata');
      await deactivateOperator(api, beto);

      expect(names(await api().get('/operators'))).toEqual(['ÁGATA', 'ZÉLIA']);
      expect(
        names(await api().get('/operators?include_inactive=true')),
      ).toEqual(['ÁGATA', 'BETO', 'ZÉLIA']);
    });

    it('não existe mais cadastro manual de operadores', async () => {
      const op = await createOperatorUser(api, 'Dani');
      expect((await api().post('/operators', { name: 'X' })).status).toBe(404);
      expect(
        (await api().patch(`/operators/${op.id}`, { name: 'Y' })).status,
      ).toBe(404);
      expect((await api().delete(`/operators/${op.id}`)).status).toBe(404);
    });

    it('restringe gestor e analista à própria filial na leitura', async () => {
      const gestor: TestUser = { role: 'manager', branchId: 1 };
      const daFilial2 = await createOperatorUser(api, 'Carla', 2);
      await createOperatorUser(api, 'Dani');

      expect(names(await api(gestor).get('/operators'))).toEqual(['DANI']);
      expectError(
        await api(gestor).get(`/operators/${daFilial2.id}`),
        404,
        /não encontrado/,
      );
      expect(names(await api().get('/operators?branch_id=2'))).toEqual([
        'CARLA',
      ]);
    });
  });

  describe('permissões', () => {
    it('qualquer usuário logado lê; operador (TV) não lança; analista não exclui', async () => {
      const tv: TestUser = { role: 'operator', branchId: 1 };
      const analista: TestUser = { role: 'analyst', branchId: 1 };
      const prod = await newProduct('P');

      expect((await api(tv).get('/products')).status).toBe(200);
      expect(
        (await api(tv).post('/products', { sku: 'S', commercial_name: 'X' }))
          .status,
      ).toBe(403);
      expect(
        (
          await api(analista).patch(`/products/${prod.id}`, {
            description: 'x',
          })
        ).status,
      ).toBe(200);
      expect((await api(analista).delete(`/products/${prod.id}`)).status).toBe(
        403,
      );
      expect((await request(app.getHttpServer()).get('/products')).status).toBe(
        401,
      );
    });

    it('recusa identificador que não é número', async () => {
      expectError(
        await api().get('/operators/abc'),
        400,
        /Identificador inválido/,
      );
    });
  });

  describe('produtos', () => {
    it('guarda nome, descrição e versão (vazia vira nula)', async () => {
      const p = await newProduct(' 4G SIMCOM ', { description: ' Modem 4G ' });
      expect(p).toMatchObject({
        commercialName: '4G SIMCOM',
        description: 'Modem 4G',
        version: null,
        active: true,
      });
      expect(
        await newProduct('GPS', { description: '  ', version: ' ' }),
      ).toMatchObject({ description: null, version: null });
    });

    it('permite o mesmo nome em versões diferentes, mas não repetir nome + versão', async () => {
      await newProduct('Rastreador', { version: 'v1' });
      await newProduct('Rastreador', { version: 'v2' });
      expectError(
        await api().post('/products', {
          sku: 'S',
          commercial_name: 'RASTREADOR',
          version: ' V1 ',
        }),
        409,
        /Já existe o produto "Rastreador v1"/,
      );
      expect(await newProduct('Rastreador')).toMatchObject({ version: null });
      expectError(
        await api().post('/products', {
          sku: 'S',
          commercial_name: 'rastreador',
        }),
        409,
        /Já existe o produto "Rastreador"\./,
      );
    });

    it('valida tamanhos', async () => {
      const post = (body: object) =>
        api().post('/products', { sku: 'S', commercial_name: 'X', ...body });
      expectError(
        await post({ commercial_name: '' }),
        400,
        /Nome é obrigatório/,
      );
      expectError(
        await post({ commercial_name: 'N'.repeat(81) }),
        400,
        /Nome deve ter no máximo 80/,
      );
      expectError(
        await post({ version: 'v'.repeat(21) }),
        400,
        /Versão deve ter no máximo 20/,
      );
      expectError(
        await post({ description: 'd'.repeat(301) }),
        400,
        /Descrição deve ter no máximo 300/,
      );
    });

    it('atualiza, desativa/reativa e lista na ordem alfabética com a versão', async () => {
      const a = await newProduct('Beta', { version: '2' });
      await newProduct('Beta', { version: '1' });
      const c = await newProduct('Alfa');

      const updated = await api().patch(`/products/${c.id}`, {
        commercial_name: 'Alfa',
        description: 'nova',
        version: '',
      });
      expect(updated.body).toMatchObject({
        description: 'nova',
        version: null,
      });

      const labels = async () =>
        (
          (await api().get('/products')).body as {
            commercialName: string;
            version: string | null;
          }[]
        ).map((p) => `${p.commercialName} ${p.version ?? ''}`.trim());
      expect(await labels()).toEqual(['Alfa', 'Beta 1', 'Beta 2']);

      await api().patch(`/products/${a.id}/active`, { active: false });
      expect(await labels()).toEqual(['Alfa', 'Beta 1']);
      const reactivated = await api().patch(`/products/${a.id}/active`, {
        active: true,
      });
      expect(reactivated.body).toMatchObject({ active: true });
    });

    it('exclui o produto levando junto os cartões, escalas e registros dele', async () => {
      const p = await newProduct('Usado');
      const outro = await newProduct('Outro');
      const op = await newOperator('ANA');
      const f = await card(p.id, 1, '2026-10-01');
      await card(p.id, 2, '2026-10-02');
      const g = await card(outro.id, 1, '2026-10-01');
      await assignWithRecord(f.id, op.id);

      expect((await api().get(`/products/${p.id}/impact`)).body).toEqual({
        cards: 2,
        cardOperators: 1,
        hourlyRecords: 1,
        variations: 0,
      });
      expect((await api().delete(`/products/${p.id}`)).status).toBe(200);

      const all = await api().get('/products?include_inactive=true');
      expect(
        (all.body as { commercialName: string }[]).map((x) => x.commercialName),
      ).toEqual(['Outro']);
      expect(
        await prisma.productionCard.findMany({ select: { id: true } }),
      ).toEqual([{ id: g.id }]);
      expect(await prisma.hourlyRecord.count()).toBe(0);
      expect(names(await api().get('/operators'))).toEqual(['ANA']);
    });

    it('não exclui produto usado em ordem de produção', async () => {
      const p = await newProduct('Com OP');
      await card(p.id, 1);
      await prisma.productionOrder.create({
        data: {
          opNumber: 'OP-1',
          targetQuantity: 10,
          branchId: 1,
          productId: p.id,
        },
      });

      expectError(
        await api().delete(`/products/${p.id}`),
        409,
        /está em 1 ordem de produção.*Prefira desativá-lo/,
      );
      expect(await prisma.productionCard.count()).toBe(1);
    });
  });

  describe('etapas e variações', () => {
    it('vêm com as etapas e variações padrão do processo, na ordem', async () => {
      const lista = await stepTemplates();
      const variacoes = (nome: string) =>
        lista.find((e) => e.name === nome).variations.map((v) => v.name);

      expect(lista.map((e) => e.name)).toEqual([
        'Montagem',
        'Soldagem',
        'Revisão',
        'Gravação',
      ]);
      expect(variacoes('Soldagem')).toEqual(['Cabos', 'Retrabalho']);
      expect(variacoes('Gravação')).toEqual(['Firmware', 'IMEI', 'Serial']);
      expect(variacoes('Montagem')).toEqual([]);
    });

    it('cria, edita e valida etapas (nome único sem diferenciar acento)', async () => {
      const nova = await created<StepTemplateBody>(
        api().post('/step-templates', {
          name: 'Embalagem',
          description: 'Última etapa',
        }),
      );
      expect(nova).toMatchObject({
        name: 'Embalagem',
        description: 'Última etapa',
        active: true,
        variations: [],
      });
      expectError(
        await api().post('/step-templates', { name: 'REVISAO' }),
        409,
        /Já existe uma etapa chamada "Revisão"/,
      );
      expectError(
        await api().post('/step-templates', { name: '' }),
        400,
        /Nome é obrigatório/,
      );
      const updated = await api().patch(`/step-templates/${nova.id}`, {
        name: 'Embalagem final',
        description: null,
      });
      expect(updated.body).toMatchObject({
        name: 'Embalagem final',
        description: null,
      });
    });

    it('cria variações por etapa; o mesmo nome pode existir em etapas diferentes', async () => {
      const soldagem = await stepNamed('Soldagem');
      const montagem = await stepNamed('Montagem');
      const post = (step_template_id: number, name: string) =>
        api().post('/step-variations', { step_template_id, name });

      const v = await created(post(soldagem.id, 'Reflow'));
      expect(v).toMatchObject({
        stepTemplateId: soldagem.id,
        name: 'Reflow',
        active: true,
      });
      expectError(
        await post(soldagem.id, 'reflow'),
        409,
        /já tem a variação "Reflow"/,
      );
      expect(await created(post(montagem.id, 'Reflow'))).toMatchObject({
        stepTemplateId: montagem.id,
      });
      expectError(await post(9999, 'X'), 404, /Etapa não encontrada/);

      const updated = await api().patch(`/step-variations/${v.id}`, {
        name: 'Reflow forno',
      });
      expect(updated.body).toMatchObject({ name: 'Reflow forno' });
    });

    it('esconde inativas por padrão: etapa inativa some, variação inativa some da etapa', async () => {
      const grav = await stepNamed('Gravação');
      const serial = grav.variations.find((v) => v.name === 'Serial');
      const gravacao = async (includeInactive: boolean) =>
        (await stepTemplates(includeInactive)).find(
          (e) => e.name === 'Gravação',
        );

      await api().patch(`/step-variations/${serial.id}/active`, {
        active: false,
      });
      expect((await gravacao(false)).variations.map((v) => v.name)).toEqual([
        'Firmware',
        'IMEI',
      ]);
      expect((await gravacao(true)).variations).toHaveLength(3);

      await api().patch(`/step-templates/${grav.id}/active`, { active: false });
      expect((await stepTemplates()).map((e) => e.name)).toEqual([
        'Montagem',
        'Soldagem',
        'Revisão',
      ]);
      expect(await stepTemplates(true)).toHaveLength(4);
      expect(
        names(await api().get(`/step-variations?step_template_id=${grav.id}`)),
      ).toEqual([]);
    });

    it('exclui a etapa levando junto as variações e os cartões dela', async () => {
      const prod = await newProduct('P');
      const op = await newOperator('ANA');
      const soldagem = await stepNamed('Soldagem');
      const montagem = await stepNamed('Montagem');
      const cabos = soldagem.variations.find((v) => v.name === 'Cabos');
      const fSold = await card(prod.id, soldagem.id, '2026-10-01', cabos.id);
      const fMont = await card(prod.id, montagem.id, '2026-10-01');
      await assignWithRecord(fSold.id, op.id);

      expect(
        (await api().get(`/step-templates/${soldagem.id}/impact`)).body,
      ).toEqual({
        cards: 1,
        cardOperators: 1,
        hourlyRecords: 1,
        variations: 2,
      });
      expect(
        (await api().delete(`/step-templates/${soldagem.id}`)).status,
      ).toBe(200);

      expect((await stepTemplates(true)).map((e) => e.name)).toEqual([
        'Montagem',
        'Revisão',
        'Gravação',
      ]);
      expect(
        names(await api().get('/step-variations?include_inactive=true')),
      ).toEqual(['Firmware', 'IMEI', 'Serial']);
      expect(
        await prisma.productionCard.findMany({ select: { id: true } }),
      ).toEqual([{ id: fMont.id }]);
    });

    it('não exclui etapa usada em ordem de produção', async () => {
      const prod = await newProduct('P');
      const revisao = await stepNamed('Revisão');
      const order = await prisma.productionOrder.create({
        data: {
          opNumber: 'OP-1',
          targetQuantity: 10,
          branchId: 1,
          productId: prod.id,
        },
      });
      await prisma.step.create({
        data: {
          orderIndex: 1,
          stepTemplateId: revisao.id,
          productionOrderId: order.id,
        },
      });

      expectError(
        await api().delete(`/step-templates/${revisao.id}`),
        409,
        /está em 1 ordem de produção.*Prefira desativá-la/,
      );
    });

    it('exclui a variação levando junto os cartões que a usam, e só eles', async () => {
      const prod = await newProduct('P');
      const grav = await stepNamed('Gravação');
      const imei = grav.variations.find((v) => v.name === 'IMEI');
      const firmware = grav.variations.find((v) => v.name === 'Firmware');
      await card(prod.id, grav.id, '2026-10-01', imei.id);
      const fFirm = await card(prod.id, grav.id, '2026-10-01', firmware.id);

      expect(
        (await api().get(`/step-variations/${imei.id}/impact`)).body,
      ).toEqual({
        cards: 1,
        cardOperators: 0,
        hourlyRecords: 0,
        variations: 0,
      });
      expect((await api().delete(`/step-variations/${imei.id}`)).status).toBe(
        200,
      );

      expect(
        (await stepNamed('Gravação')).variations.map((v) => v.name),
      ).toEqual(['Firmware', 'Serial']);
      expect(
        await prisma.productionCard.findMany({ select: { id: true } }),
      ).toEqual([{ id: fFirm.id }]);
    });
  });
});
