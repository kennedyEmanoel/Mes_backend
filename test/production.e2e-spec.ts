import { INestApplication } from '@nestjs/common';
import { Response } from 'supertest';
import { App } from 'supertest/types';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './utils/test-db';
import {
  ADMIN,
  apiClient,
  createOperatorUser,
  createTestApp,
  deactivateOperator,
  expectError,
  OperatorBody,
  TestUser,
} from './utils/test-app';

const DIA = '2026-10-05';

interface Named {
  id: number;
  name: string;
}
interface RecordBody {
  id: number;
  timeSlot: string;
  target: number;
  produced: number;
}
interface CardOperatorBody {
  id: number;
  operatorId: number;
  name: string;
  orderIndex: number;
  records: RecordBody[];
}
interface CardBody {
  id: number;
  date: string;
  branchId: number;
  variation: string | null;
  defaultHourlyTarget: number;
  operators: CardOperatorBody[];
}
interface DayCardBody {
  id: number;
  label: string;
  product: string;
  operators: number;
  totalProduced: number;
  totalTarget: number;
  efficiency: number | null;
}
interface DashboardCardBody {
  label: string;
  product: string;
  totalProduced: number;
  totalTarget: number;
  efficiency: number | null;
  byOperator: { name: string; totalProduced: number; totalTarget: number }[];
  byHour: { timeSlot: string; produced: number; target: number }[];
}
interface DashboardBody {
  product: string;
  total: { produced: number; target: number };
  cards: DashboardCardBody[];
}

describe('Produção e painel (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let api: ReturnType<typeof apiClient>;

  let produto: { id: number };
  let outroProduto: { id: number };
  let joao: OperatorBody;
  let maria: OperatorBody;
  let montagem: Named & { variations: Named[] };
  let soldagem: Named & { variations: Named[] };
  let gravacao: Named & { variations: Named[] };

  const variation = (step: { variations: Named[] }, name: string) =>
    step.variations.find((v) => v.name === name);

  function open(extra: object = {}, user: TestUser = ADMIN) {
    return api(user).post('/production-cards', {
      date: DIA,
      product_id: produto.id,
      step_template_id: montagem.id,
      default_hourly_target: 40,
      ...extra,
    });
  }

  async function openCard(extra: object = {}) {
    const res = await open(extra);
    expect([200, 201]).toContain(res.status);
    return (res.body as { card: CardBody }).card;
  }

  async function findCard(extra: Record<string, string | number> = {}) {
    const params = new URLSearchParams({
      date: DIA,
      product_id: String(produto.id),
      step_template_id: String(montagem.id),
      ...Object.fromEntries(
        Object.entries(extra).map(([k, v]) => [k, String(v)]),
      ),
    });
    const res = await api().get(`/production-cards?${params.toString()}`);
    expect(res.status).toBe(200);
    return (res.body as { card: CardBody | null }).card;
  }

  async function addOperator(cardId: number, operatorId: number) {
    const res = await api().post(`/production-cards/${cardId}/operators`, {
      operator_id: operatorId,
    });
    return (res.body as { cardOperator: CardOperatorBody }).cardOperator;
  }

  function record(
    cardOperatorId: number,
    time_slot: string,
    target: number,
    produced: number,
  ) {
    return api().put(`/production-cards/operators/${cardOperatorId}/records`, {
      time_slot,
      target,
      produced,
    });
  }

  async function saveRecord(
    cardOperatorId: number,
    timeSlot: string,
    target: number,
    produced: number,
  ) {
    const res = await record(cardOperatorId, timeSlot, target, produced);
    expect(res.status).toBe(200);
    return res.body as RecordBody;
  }

  const dayCards = async (date = DIA) =>
    (await api().get(`/production-cards/day?date=${date}`))
      .body as DayCardBody[];

  async function dashboard(query = '') {
    const res = await api().get(`/dashboard?date=${DIA}${query}`);
    expect(res.status).toBe(200);
    return res.body as DashboardBody;
  }

  const body = <T>(res: Response) => res.body as T;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    api = apiClient(app);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    produto = body(
      await api().post('/products', {
        sku: 'S1',
        commercial_name: '4G SIMCOM',
      }),
    );
    outroProduto = body(
      await api().post('/products', {
        sku: 'S2',
        commercial_name: 'GPS 2G',
        version: 'v2',
      }),
    );
    joao = await createOperatorUser(api, 'João');
    maria = await createOperatorUser(api, 'Maria');
    const etapas = body<(Named & { variations: Named[] })[]>(
      await api().get('/step-templates'),
    );
    [montagem, soldagem, , gravacao] = etapas;
  });

  afterAll(() => app.close());

  describe('cartões (abrir, consultar, meta padrão)', () => {
    it('cria o cartão com os nomes resolvidos e sem operadores, guardando a data sem fuso', async () => {
      const res = await open();
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        created: true,
        card: {
          date: DIA,
          branchId: 1,
          product: '4G SIMCOM',
          stepTemplate: 'Montagem',
          variation: null,
          variationId: null,
          label: 'Montagem',
          defaultHourlyTarget: 40,
          operators: [],
        },
      });
      const [stored] = await prisma.$queryRaw<{ date: string }[]>`
        SELECT to_char(date, 'YYYY-MM-DD') AS date FROM production_cards`;
      expect(stored.date).toBe(DIA);
    });

    it('é idempotente: a mesma data/produto/etapa/variação devolve o mesmo cartão', async () => {
      const a = await openCard();
      const res = await open({ default_hourly_target: 99 });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        created: false,
        card: { id: a.id, defaultHourlyTarget: 40 },
      });
    });

    it('trata variações diferentes (e "sem variação") como cartões diferentes', async () => {
      const cabos = variation(soldagem, 'Cabos');
      const retrab = variation(soldagem, 'Retrabalho');
      const base = { step_template_id: soldagem.id };

      const semVar = await openCard(base);
      const comCabos = await openCard({ ...base, variation_id: cabos.id });
      const comRetrab = await openCard({ ...base, variation_id: retrab.id });
      expect(new Set([semVar.id, comCabos.id, comRetrab.id]).size).toBe(3);
      expect(comRetrab.variation).toBe('Retrabalho');
      expect((await openCard({ ...base, variation_id: cabos.id })).id).toBe(
        comCabos.id,
      );
      expect((await openCard({ ...base, variation_id: null })).id).toBe(
        semVar.id,
      );
    });

    it('consulta sem criar: devolve null quando não existe', async () => {
      expect(await findCard()).toBeNull();
      const f = await openCard();
      expect((await findCard()).id).toBe(f.id);
      expect(await findCard({ product_id: outroProduto.id })).toBeNull();
      expect(await prisma.productionCard.count()).toBe(1);
    });

    it('valida data, ids e meta', async () => {
      expectError(await open({ date: '05/10/2026' }), 400, /Data inválida/);
      expectError(await open({ date: '2026-02-30' }), 400, /Data inválida/);
      expectError(await open({ product_id: 0 }), 400, /Produto inválido/);
      expectError(
        await open({ product_id: 9999 }),
        404,
        /Produto não encontrado/,
      );
      expectError(
        await open({ step_template_id: 9999 }),
        404,
        /Etapa não encontrada/,
      );
      expectError(
        await open({ default_hourly_target: -1 }),
        400,
        /Meta por hora/,
      );
    });

    it('só aceita variação que pertença à etapa e esteja ativa', async () => {
      const firmware = variation(gravacao, 'Firmware');
      expectError(
        await open({
          step_template_id: soldagem.id,
          variation_id: firmware.id,
        }),
        400,
        /não pertence à etapa Soldagem/,
      );
      expectError(
        await open({ step_template_id: gravacao.id, variation_id: 9999 }),
        404,
        /Variação não encontrada/,
      );

      await api().patch(`/step-variations/${firmware.id}/active`, {
        active: false,
      });
      expectError(
        await open({
          step_template_id: gravacao.id,
          variation_id: firmware.id,
        }),
        400,
        /está inativa/,
      );
    });

    it('não cria cartão novo com produto ou etapa inativos, mas continua abrindo o que já existe', async () => {
      const existente = await openCard();
      await api().patch(`/products/${produto.id}/active`, { active: false });
      await api().patch(`/step-templates/${montagem.id}/active`, {
        active: false,
      });

      expect((await openCard()).id).toBe(existente.id);
      expectError(
        await open({ date: '2026-10-06' }),
        400,
        /produto 4G SIMCOM está inativo/,
      );
      await api().patch(`/products/${produto.id}/active`, { active: true });
      expectError(
        await open({ date: '2026-10-06' }),
        400,
        /etapa Montagem está inativa/,
      );
    });

    it('atualiza a meta padrão', async () => {
      const f = await openCard();
      const patch = (id: number, value: number) =>
        api().patch(`/production-cards/${id}/default-target`, {
          default_hourly_target: value,
        });

      expect((await patch(f.id, 55)).body).toMatchObject({
        defaultHourlyTarget: 55,
      });
      expect((await findCard()).defaultHourlyTarget).toBe(55);
      expectError(await patch(9999, 10), 404, /Cartão não encontrado/);
      expectError(await patch(f.id, 1.5), 400, /número inteiro/);
    });

    it('restringe o cartão à filial do usuário', async () => {
      const gestor2: TestUser = { role: 'manager', branchId: 2 };
      const daMatriz = await openCard();

      expectError(
        await api(gestor2).get(`/production-cards/${daMatriz.id}`),
        404,
        /Cartão não encontrado/,
      );
      expectError(await open({ branch_id: 1 }, gestor2), 403, /sua filial/);

      const res = await open({}, gestor2);
      expect(res.status).toBe(201);
      expect(body<{ card: CardBody }>(res).card).toMatchObject({ branchId: 2 });
      const doDia = body<DayCardBody[]>(
        await api(gestor2).get(`/production-cards/day?date=${DIA}`),
      );
      expect(doDia.map((c) => c.id)).toEqual([
        body<{ card: CardBody }>(res).card.id,
      ]);
    });
  });

  describe('escala de operadores e registros hora a hora', () => {
    it('escala operadores em ordem e não repete o mesmo operador', async () => {
      const f = await openCard();
      const a = await addOperator(f.id, joao.id);
      const b = await addOperator(f.id, maria.id);
      const repetido = await api().post(`/production-cards/${f.id}/operators`, {
        operator_id: joao.id,
      });

      expect(a).toMatchObject({ name: 'JOÃO', orderIndex: 0, records: [] });
      expect(b).toMatchObject({ name: 'MARIA', orderIndex: 1 });
      expect(repetido.status).toBe(200);
      expect(repetido.body).toMatchObject({
        created: false,
        cardOperator: { id: a.id },
      });
      expect((await findCard()).operators.map((o) => o.name)).toEqual([
        'JOÃO',
        'MARIA',
      ]);
    });

    it('recusa operador inexistente, inativo, de outra filial ou cartão inexistente', async () => {
      const f = await openCard();
      const add = (cardId: number, operator_id: number) =>
        api().post(`/production-cards/${cardId}/operators`, { operator_id });

      expectError(await add(f.id, 9999), 404, /Operador não encontrado/);
      expectError(await add(9999, joao.id), 404, /Cartão não encontrado/);
      await deactivateOperator(api, maria);
      expectError(
        await add(f.id, maria.id),
        400,
        /operador MARIA está inativo/,
      );
      const daFilial2 = await createOperatorUser(api, 'Zeca', 2);
      expectError(await add(f.id, daFilial2.id), 400, /de outra filial/);
    });

    it('grava e atualiza (upsert) o registro de uma hora', async () => {
      const f = await openCard();
      const op = await addOperator(f.id, joao.id);
      const bloco = '07:12 - 08:00';

      const r1 = await saveRecord(op.id, bloco, 40, 35);
      const r2 = await saveRecord(op.id, bloco, 40, 42);
      expect(r2.id).toBe(r1.id);
      expect(r2).toMatchObject({ timeSlot: bloco, target: 40, produced: 42 });

      expect((await findCard()).operators[0].records).toEqual([r2]);
      expect(await prisma.hourlyRecord.count()).toBe(1);
    });

    it('valida o registro, inclusive contra a grade do dia', async () => {
      const f = await openCard();
      const op = await addOperator(f.id, joao.id);
      const bloco = '07:12 - 08:00';

      expectError(
        await record(op.id, bloco, 0, 0),
        400,
        /Meta deve ser maior que zero/,
      );
      expectError(await record(op.id, bloco, 40, -1), 400, /Realizado/);
      expectError(await record(op.id, '', 40, 0), 400, /Horário é obrigatório/);
      expectError(
        await record(9999, bloco, 40, 0),
        404,
        /Operador não encontrado neste cartão/,
      );
      expectError(
        await record(op.id, '07:00 - 08:00', 40, 0),
        400,
        /"07:00 - 08:00" não faz parte da grade/,
      );
    });

    it('usa a grade do dia da semana da data do cartão (sábado não tem faixas na grade padrão)', async () => {
      const slots = async (date: string) =>
        body<{ label: string }[]>(
          await api().get(`/time-slots?date=${date}`),
        ).map((s) => s.label);

      expect(await slots(DIA)).toHaveLength(9);
      expect((await slots(DIA))[0]).toBe('07:12 - 08:00');
      expect(await slots('2026-10-10')).toEqual([]);
      expectError(
        await api().get('/time-slots?date=2026-13-01'),
        400,
        /Data inválida/,
      );

      const sabado = await openCard({ date: '2026-10-10' });
      const op = await addOperator(sabado.id, joao.id);
      expectError(
        await record(op.id, '07:12 - 08:00', 40, 10),
        400,
        /não faz parte da grade/,
      );
    });

    it('remover o operador do cartão apaga os registros dele, e só os dele', async () => {
      const f = await openCard();
      const a = await addOperator(f.id, joao.id);
      const b = await addOperator(f.id, maria.id);
      await saveRecord(a.id, '07:12 - 08:00', 40, 30);
      await saveRecord(b.id, '07:12 - 08:00', 40, 20);

      const res = await api().delete(`/production-cards/operators/${a.id}`);
      expect(res.status).toBe(200);

      const completa = await findCard();
      expect(completa.operators.map((o) => o.name)).toEqual(['MARIA']);
      expect(completa.operators[0].records).toHaveLength(1);
      expect(await prisma.hourlyRecord.count()).toBe(1);
      expectError(
        await api().delete(`/production-cards/operators/${a.id}`),
        404,
        /Operador não encontrado neste cartão/,
      );
    });
  });

  describe('excluir cartão', () => {
    it('mostra o impacto e apaga o cartão com a escala e os registros, sem tocar nos outros', async () => {
      const a = await openCard();
      const b = await openCard({ step_template_id: soldagem.id });
      const opA = await addOperator(a.id, joao.id);
      const opB = await addOperator(b.id, joao.id);
      await addOperator(a.id, maria.id);
      for (const h of ['07:12 - 08:00', '08:00 - 09:00']) {
        await saveRecord(opA.id, h, 40, 30);
      }
      await saveRecord(opB.id, '07:12 - 08:00', 40, 30);

      expect(
        (await api().get(`/production-cards/${a.id}/impact`)).body,
      ).toEqual({
        cards: 1,
        cardOperators: 2,
        hourlyRecords: 2,
        variations: 0,
      });
      expect(
        (
          await api({ role: 'analyst', branchId: 1 }).delete(
            `/production-cards/${a.id}`,
          )
        ).status,
      ).toBe(403);
      expect((await api().delete(`/production-cards/${a.id}`)).status).toBe(
        200,
      );

      expect((await dayCards()).map((c) => c.id)).toEqual([b.id]);
      expect(await prisma.hourlyRecord.count()).toBe(1);
      expect(body<Named[]>(await api().get('/operators'))).toHaveLength(2);
      expectError(
        await api().delete(`/production-cards/${a.id}`),
        404,
        /Cartão não encontrado/,
      );
    });
  });

  describe('o que já existe (cartões do dia e dias com registro)', () => {
    it('lista os cartões do dia com operadores e totais, e abre um deles pelo id', async () => {
      const m = await openCard();
      const op = await addOperator(m.id, joao.id);
      await saveRecord(op.id, '07:12 - 08:00', 40, 30);
      await openCard({
        step_template_id: gravacao.id,
        variation_id: variation(gravacao, 'IMEI').id,
        product_id: outroProduto.id,
      });

      const cartoes = await dayCards();
      expect(
        cartoes.map((c) => [
          c.label,
          c.product,
          c.operators,
          c.totalProduced,
          c.totalTarget,
        ]),
      ).toEqual([
        ['Montagem', '4G SIMCOM', 1, 30, 40],
        ['Gravação · IMEI', 'GPS 2G v2', 0, 0, 0],
      ]);
      expect(cartoes[0].efficiency).toBe(75);
      expect(cartoes[1].efficiency).toBeNull();
      expect(await dayCards('2026-01-01')).toEqual([]);

      const porId = body<CardBody>(
        await api().get(`/production-cards/${cartoes[0].id}`),
      );
      expect(porId.operators[0].records).toHaveLength(1);
      expectError(
        await api().get('/production-cards/9999'),
        404,
        /Cartão não encontrado/,
      );
    });

    it('lista os dias mais recentes que têm cartões, com os totais', async () => {
      const f1 = await openCard({ date: '2026-10-01' });
      const op = await addOperator(f1.id, joao.id);
      await saveRecord(op.id, '07:12 - 08:00', 40, 36);
      await openCard({ date: '2026-10-03' });
      await openCard({ date: '2026-10-03', step_template_id: soldagem.id });

      expect((await api().get('/production-cards/days')).body).toEqual([
        { date: '2026-10-03', cards: 2, totalProduced: 0, totalTarget: 0 },
        { date: '2026-10-01', cards: 1, totalProduced: 36, totalTarget: 40 },
      ]);
      expect(
        body<{ date: string }[]>(
          await api().get('/production-cards/days?limit=1'),
        ).map((d) => d.date),
      ).toEqual(['2026-10-03']);
      expectError(
        await api().get('/production-cards/days?limit=0'),
        400,
        /Limite de dias inválido/,
      );
    });

    it('entrega as opções ativas para os filtros', async () => {
      await deactivateOperator(api, maria);
      const options = body<{
        products: { label: string }[];
        stepTemplates: (Named & { variations: Named[] })[];
        operators: Named[];
      }>(await api().get('/production-cards/options'));

      expect(options.products.map((p) => p.label)).toEqual([
        '4G SIMCOM',
        'GPS 2G v2',
      ]);
      expect(options.operators.map((o) => o.name)).toEqual(['JOÃO']);
      expect(
        options.stepTemplates.find((s) => s.name === 'Gravação').variations,
      ).toHaveLength(3);
    });
  });

  describe('painel por etapas', () => {
    async function preencher() {
      const m = await openCard();
      const mj = await addOperator(m.id, joao.id);
      const mm = await addOperator(m.id, maria.id);
      await saveRecord(mj.id, '07:12 - 08:00', 40, 38);
      await saveRecord(mj.id, '08:00 - 09:00', 40, 41);
      await saveRecord(mm.id, '07:12 - 08:00', 40, 20);

      const g = await openCard({
        step_template_id: gravacao.id,
        variation_id: variation(gravacao, 'IMEI').id,
        default_hourly_target: 30,
      });
      const gm = await addOperator(g.id, maria.id);
      await saveRecord(gm.id, '07:12 - 08:00', 30, 29);

      const s = await openCard({
        product_id: outroProduto.id,
        step_template_id: soldagem.id,
        default_hourly_target: 50,
      });
      const sj = await addOperator(s.id, joao.id);
      await saveRecord(sj.id, '07:12 - 08:00', 50, 55);
    }

    it('soma o dia todo por cartão, operador e hora, na ordem do processo', async () => {
      await preencher();
      const d = await dashboard();

      expect(d.product).toBe('Todos');
      expect(d.total).toEqual({
        produced: 38 + 41 + 20 + 29 + 55,
        target: 40 + 40 + 40 + 30 + 50,
      });
      expect(d.cards.map((e) => e.label)).toEqual([
        'Montagem',
        'Soldagem',
        'Gravação · IMEI',
      ]);
      expect(d.cards.map((e) => e.product)).toEqual([
        '4G SIMCOM',
        'GPS 2G v2',
        '4G SIMCOM',
      ]);

      const resumo = d.cards[0];
      expect(resumo).toMatchObject({
        totalProduced: 99,
        totalTarget: 120,
        balance: -21,
        stepTemplate: 'Montagem',
        variation: null,
      });
      expect(resumo.efficiency).toBeCloseTo(82.5);
      expect(resumo.byOperator).toEqual([
        { name: 'JOÃO', totalProduced: 79, totalTarget: 80 },
        { name: 'MARIA', totalProduced: 20, totalTarget: 40 },
      ]);
      expect(resumo.byHour).toEqual([
        { timeSlot: '07:12 - 08:00', produced: 58, target: 80 },
        { timeSlot: '08:00 - 09:00', produced: 41, target: 40 },
      ]);
    });

    it('com uma faixa de horário, os totais por operador consideram só aquela hora (e operador sem registro aparece zerado)', async () => {
      await preencher();
      const d = await dashboard(
        `&time_slot=${encodeURIComponent('08:00 - 09:00')}`,
      );
      const m = d.cards[0];

      expect(m.byOperator).toEqual([
        { name: 'JOÃO', totalProduced: 41, totalTarget: 40 },
        { name: 'MARIA', totalProduced: 0, totalTarget: 0 },
      ]);
      expect(m.byHour).toHaveLength(2);
      expect(d.cards.find((e) => e.label === 'Soldagem')).toMatchObject({
        totalProduced: 0,
        totalTarget: 0,
        efficiency: null,
      });
      expect(d.total).toEqual({ produced: 41, target: 40 });
    });

    it('filtra por produto', async () => {
      await preencher();
      const d = await dashboard(`&product_id=${outroProduto.id}`);
      expect(d.product).toBe('GPS 2G v2');
      expect(d.cards.map((e) => e.label)).toEqual(['Soldagem']);
      expect(d.total).toEqual({ produced: 55, target: 50 });
      expectError(
        await api().get(`/dashboard?date=${DIA}&product_id=9999`),
        404,
        /Produto não encontrado/,
      );
    });

    it('dia sem cartões devolve lista vazia e totais zerados; a TV (papel operator) consegue ler', async () => {
      const res = await api({ role: 'operator', branchId: 1 }).get(
        '/dashboard?date=2026-01-01',
      );
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        cards: [],
        total: { produced: 0, target: 0 },
      });
    });
  });

  describe('resumo da tela inicial', () => {
    interface OperatorPerf {
      name: string;
      produced: number;
      target: number;
      efficiency: number;
    }
    interface SummaryBody {
      today: { produced: number; target: number; efficiency: number | null };
      previousDay: { date: string; produced: number; target: number } | null;
      month: { start: string; end: string; produced: number; target: number };
      week: { start: string; end: string };
      operators: {
        registered: number;
        criticalToday: OperatorPerf[];
        criticalWeek: OperatorPerf[];
        top: OperatorPerf[];
        bottom: OperatorPerf[];
      };
      stepsBelowTarget: {
        label: string;
        product: string;
        efficiency: number;
      }[];
    }

    const SEXTA = '2026-10-02';
    const SABADO = '2026-10-03';
    const names = (list: OperatorPerf[]) => list.map((o) => o.name);

    async function summary(date = DIA, user: TestUser = ADMIN) {
      const res = await api(user).get(`/dashboard/summary?date=${date}`);
      expect(res.status).toBe(200);
      return res.body as SummaryBody;
    }

    // DIA é segunda-feira. JOÃO 134/130 (103%), MARIA 49/70 (70%, crítica).
    async function preencher() {
      const m = await openCard();
      const mj = await addOperator(m.id, joao.id);
      const mm = await addOperator(m.id, maria.id);
      await saveRecord(mj.id, '07:12 - 08:00', 40, 38);
      await saveRecord(mj.id, '08:00 - 09:00', 40, 41);
      await saveRecord(mm.id, '07:12 - 08:00', 40, 20);

      const g = await openCard({
        step_template_id: gravacao.id,
        variation_id: variation(gravacao, 'IMEI').id,
        default_hourly_target: 30,
      });
      await saveRecord(
        (await addOperator(g.id, maria.id)).id,
        '07:12 - 08:00',
        30,
        29,
      );

      const s = await openCard({
        product_id: outroProduto.id,
        step_template_id: soldagem.id,
        default_hourly_target: 50,
      });
      await saveRecord(
        (await addOperator(s.id, joao.id)).id,
        '07:12 - 08:00',
        50,
        55,
      );

      // Sexta com produção; sábado com cartão aberto mas sem registro (não conta como "dia anterior").
      const sexta = await openCard({ date: SEXTA });
      await saveRecord(
        (await addOperator(sexta.id, joao.id)).id,
        '07:12 - 08:00',
        40,
        30,
      );
      await openCard({ date: SABADO });
    }

    it('totaliza o dia e o mês e compara com o último dia que teve produção', async () => {
      await preencher();
      const s = await summary();

      expect(s.today).toMatchObject({ produced: 183, target: 200 });
      expect(s.today.efficiency).toBeCloseTo(91.5);
      expect(s.previousDay).toMatchObject({
        date: SEXTA,
        produced: 30,
        target: 40,
      });
      expect(s.month).toMatchObject({
        start: '2026-10-01',
        end: DIA,
        produced: 213,
        target: 240,
      });
      expect(s.week).toEqual({ start: DIA, end: DIA });
    });

    it('lista operadores críticos, melhores/piores sem repetir ninguém e etapas abaixo da meta', async () => {
      await preencher();
      const s = await summary();

      expect(s.operators.registered).toBe(2);
      expect(names(s.operators.criticalToday)).toEqual(['MARIA']);
      expect(s.operators.criticalToday[0]).toMatchObject({
        produced: 49,
        target: 70,
      });
      // Só 2 pessoas no dia: as duas entram nos melhores e a lista de piores fica vazia.
      expect(names(s.operators.top)).toEqual(['JOÃO', 'MARIA']);
      expect(s.operators.bottom).toEqual([]);
      // Do pior para o melhor; Soldagem (110%) bateu a meta e não aparece.
      expect(s.stepsBelowTarget.map((e) => e.label)).toEqual([
        'Montagem',
        'Gravação · IMEI',
      ]);
      expect(s.stepsBelowTarget[0].efficiency).toBeCloseTo(82.5);
    });

    it('a semana acumula desde segunda: no dia seguinte, sem registros, MARIA continua crítica na semana', async () => {
      await preencher();
      const s = await summary('2026-10-06');

      expect(s.today).toEqual({ produced: 0, target: 0, efficiency: null });
      expect(s.previousDay).toMatchObject({ date: DIA, produced: 183 });
      expect(s.operators.criticalToday).toEqual([]);
      expect(names(s.operators.criticalWeek)).toEqual(['MARIA']);
      expect(s.operators.top).toEqual([]);
      expect(s.stepsBelowTarget).toEqual([]);
    });

    it('respeita a filial: gestor de outra filial não vê a matriz e não recebe os números dela', async () => {
      await preencher();
      const gestor2: TestUser = { role: 'manager', branchId: 2 };

      expectError(
        await api(gestor2).get(`/dashboard/summary?date=${DIA}&branch_id=1`),
        403,
        /sua filial/,
      );
      const s = await summary(DIA, gestor2);
      expect(s.today).toMatchObject({ produced: 0, target: 0 });
      expect(s.previousDay).toBeNull();
      expect(s.operators.registered).toBe(0);
    });

    it('exige uma data válida', async () => {
      expect((await api().get('/dashboard/summary')).status).toBe(400);
      expect(
        (await api().get('/dashboard/summary?date=2026-02-30')).status,
      ).toBe(400);
    });
  });
});
