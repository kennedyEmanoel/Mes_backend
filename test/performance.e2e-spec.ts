import { INestApplication } from '@nestjs/common';
import { Response } from 'supertest';
import { App } from 'supertest/types';
import { PrismaService } from '../src/prisma/prisma.service';
import type {
  PerformanceAnalysis,
  PerformanceOption,
} from '../src/performance/performance.constants';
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

const B1 = '07:12 - 08:00';
const B2 = '08:00 - 09:00';

interface Named {
  id: number;
  name: string;
}

describe('Análise de desempenho (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let api: ReturnType<typeof apiClient>;

  let ana: OperatorBody;
  let beto: OperatorBody;
  let produto: { id: number };
  let outroProduto: { id: number };
  let montagem: Named;
  let soldagem: Named & { variations: Named[] };
  let cabos: number;
  let retrabalho: number;

  const body = <T>(res: Response) => res.body as T;

  async function openCard(
    date: string,
    opts: {
      productId?: number;
      stepTemplateId?: number;
      variationId?: number | null;
    } = {},
  ) {
    const res = await api().post('/production-cards', {
      date,
      product_id: opts.productId ?? produto.id,
      step_template_id: opts.stepTemplateId ?? montagem.id,
      variation_id: opts.variationId ?? null,
      default_hourly_target: 40,
    });
    return body<{ card: { id: number } }>(res).card;
  }

  async function addOperator(cardId: number, operatorId: number) {
    const res = await api().post(`/production-cards/${cardId}/operators`, {
      operator_id: operatorId,
    });
    return body<{ cardOperator: { id: number } }>(res).cardOperator;
  }

  async function register(
    operatorId: number,
    date: string,
    slots: [string, number, number][],
    opts: {
      productId?: number;
      stepTemplateId?: number;
      variationId?: number | null;
    } = {},
  ) {
    const card = await openCard(date, opts);
    const cardOperator = await addOperator(card.id, operatorId);
    for (const [time_slot, target, produced] of slots) {
      const res = await api().put(
        `/production-cards/operators/${cardOperator.id}/records`,
        { time_slot, target, produced },
      );
      expect(res.status).toBe(200);
    }
  }

  const filter = (extra: Record<string, string | number> = {}) => ({
    operator_id: ana.id,
    product_id: produto.id,
    step_template_id: montagem.id,
    variation: 'all',
    start: '2026-10-05',
    end: '2026-10-11',
    ...extra,
  });

  function analyzeRequest(
    extra: Record<string, string | number> = {},
    user?: TestUser,
  ) {
    const params = new URLSearchParams(
      Object.entries(filter(extra)).map(([k, v]) => [k, String(v)]),
    );
    return api(user).get(`/performance?${params.toString()}`);
  }

  async function analyze(extra: Record<string, string | number> = {}) {
    const res = await analyzeRequest(extra);
    expect(res.status).toBe(200);
    return body<PerformanceAnalysis>(res);
  }

  const options = async (user?: TestUser) =>
    body<PerformanceOption[]>(await api(user).get('/performance/options'));

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
    api = apiClient(app);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    ana = await createOperatorUser(api, 'Ana');
    beto = await createOperatorUser(api, 'Beto');
    produto = body(
      await api().post('/products', {
        sku: 'S1',
        commercial_name: '4G SIMCOM',
      }),
    );
    outroProduto = body(
      await api().post('/products', {
        sku: 'S2',
        commercial_name: 'GPS',
        version: 'v2',
      }),
    );
    const steps = body<(Named & { variations: Named[] })[]>(
      await api().get('/step-templates'),
    );
    montagem = steps.find((s) => s.name === 'Montagem');
    soldagem = steps.find((s) => s.name === 'Soldagem');
    cabos = soldagem.variations.find((v) => v.name === 'Cabos').id;
    retrabalho = soldagem.variations.find((v) => v.name === 'Retrabalho').id;
  });

  afterAll(() => app.close());

  describe('opções da análise', () => {
    it('lista só combinações com registros, com rótulos, primeira/última data e dias', async () => {
      await register(ana.id, '2026-10-05', [[B1, 40, 38]]);
      await register(ana.id, '2026-10-07', [[B1, 40, 40]]);
      await register(ana.id, '2026-10-06', [[B1, 50, 45]], {
        productId: outroProduto.id,
        stepTemplateId: soldagem.id,
        variationId: cabos,
      });

      const card = await openCard('2026-10-08');
      await addOperator(card.id, beto.id);

      const opcoes = await options();
      expect(
        opcoes.map((o) => [
          o.operator,
          o.product,
          o.stepTemplate,
          o.variation,
          o.firstDate,
          o.lastDate,
          o.days,
        ]),
      ).toEqual([
        ['ANA', '4G SIMCOM', 'Montagem', null, '2026-10-05', '2026-10-07', 2],
        ['ANA', 'GPS v2', 'Soldagem', 'Cabos', '2026-10-06', '2026-10-06', 1],
      ]);
      expect(opcoes.every((o) => o.operatorActive)).toBe(true);
    });

    it('mantém operador inativo (o histórico dele continua analisável)', async () => {
      await register(ana.id, '2026-10-05', [[B1, 40, 38]]);
      await deactivateOperator(api, ana);
      expect((await options())[0]).toMatchObject({
        operator: 'ANA',
        operatorActive: false,
      });
    });

    it('sem registros não há opções', async () => {
      expect(await options()).toEqual([]);
    });

    it('mostra só as combinações da filial do usuário', async () => {
      await register(ana.id, '2026-10-05', [[B1, 40, 38]]);
      expect(await options({ role: 'manager', branchId: 2 })).toEqual([]);
      expect(await options({ role: 'operator', branchId: 1 })).toHaveLength(1);
    });
  });

  describe('análise de desempenho', () => {
    it('devolve o contexto, os totais e a quebra por dia e hora do operador', async () => {
      await register(ana.id, '2026-10-05', [
        [B1, 40, 38],
        [B2, 40, 42],
      ]);
      await register(ana.id, '2026-10-06', [[B1, 40, 20]]);

      const a = await analyze();
      expect(a.filter).toMatchObject({
        operator: 'ANA',
        product: '4G SIMCOM',
        stepTemplate: 'Montagem',
        variationLabel: 'Todas',
        start: '2026-10-05',
        end: '2026-10-11',
        periodDays: 7,
      });
      expect(a.overall).toMatchObject({
        totalTarget: 120,
        totalProduced: 100,
        recordedDays: 2,
        recordedSlots: 3,
      });
      expect(a.overall.overallEfficiency).toBeCloseTo(83.33, 1);
      expect(
        a.days[0].hours
          .slice(0, 2)
          .map((h) => [h.timeSlot, h.target, h.produced]),
      ).toEqual([
        [B1, 40, 38],
        [B2, 40, 42],
      ]);
    });

    it('não mistura registros de outro operador, produto ou etapa', async () => {
      await register(ana.id, '2026-10-05', [[B1, 40, 40]]);
      await register(beto.id, '2026-10-05', [[B1, 40, 10]]);
      await register(ana.id, '2026-10-06', [[B1, 40, 10]], {
        productId: outroProduto.id,
      });
      await register(ana.id, '2026-10-07', [[B1, 40, 10]], {
        stepTemplateId: soldagem.id,
      });

      const a = await analyze();
      expect(a.overall).toMatchObject({
        totalTarget: 40,
        totalProduced: 40,
        recordedDays: 1,
      });
    });

    it('o período inclui os dois extremos e exclui o que está fora', async () => {
      // 04/10 e 11/10 são domingos: a faixa B1 passa a valer todos os dias, como numa fábrica que trabalha no fim de semana.
      await prisma.timeSlot.updateMany({
        where: { start: '07:12' },
        data: { weekdays: [1, 2, 3, 4, 5, 6, 7] },
      });
      await register(ana.id, '2026-10-04', [[B1, 40, 40]]);
      await register(ana.id, '2026-10-05', [[B1, 40, 30]]);
      await register(ana.id, '2026-10-11', [[B1, 40, 20]]);
      await register(ana.id, '2026-10-12', [[B1, 40, 40]]);

      const a = await analyze();
      expect(a.overall).toMatchObject({ totalTarget: 80, totalProduced: 50 });
      expect(a.days.map((d) => d.date)).toContain('2026-10-11');
    });

    it('filtra por variação: específica, "sem variação" ou todas', async () => {
      await register(ana.id, '2026-10-05', [[B1, 40, 40]], {
        stepTemplateId: soldagem.id,
        variationId: cabos,
      });
      await register(ana.id, '2026-10-06', [[B1, 40, 20]], {
        stepTemplateId: soldagem.id,
        variationId: retrabalho,
      });
      await register(ana.id, '2026-10-07', [[B1, 40, 10]], {
        stepTemplateId: soldagem.id,
        variationId: null,
      });
      const base = { step_template_id: soldagem.id };
      const produced = async (variation: string | number) =>
        (await analyze({ ...base, variation })).overall.totalProduced;

      expect(await produced(cabos)).toBe(40);
      expect(await produced(retrabalho)).toBe(20);
      expect(await produced('none')).toBe(10);
      expect(await produced('all')).toBe(70);
      expect(
        (await analyze({ ...base, variation: cabos })).filter.variationLabel,
      ).toBe('Cabos');
      expect(
        (await analyze({ ...base, variation: 'none' })).filter.variationLabel,
      ).toBe('Sem variação');
    });

    it('período sem registros devolve análise vazia, não erro', async () => {
      const a = await analyze();
      expect(a.overall.recordedSlots).toBe(0);
      expect(a.overall.overallEfficiency).toBeNull();
    });

    it('as colunas de faixa vêm da grade cadastrada, mais as faixas antigas que aparecem nos registros', async () => {
      await register(ana.id, '2026-10-05', [['16:00 - 17:12', 40, 40]]);
      await prisma.timeSlot.updateMany({
        where: { start: '16:00' },
        data: { active: false },
      });
      await prisma.timeSlot.create({
        data: {
          start: '17:12',
          end: '18:00',
          weekdays: [5],
          orderIndex: 9,
        },
      });

      const slots = (await analyze()).slots.map((s) => s.timeSlot);
      expect(slots).toHaveLength(10);
      expect(slots).toContain('16:00 - 17:12');
      expect(slots[slots.length - 1]).toBe('17:12 - 18:00');
    });
  });

  describe('validação do período e dos filtros', () => {
    it('exige pelo menos 7 dias (1 semana)', async () => {
      expect(
        (await analyzeRequest({ start: '2026-10-05', end: '2026-10-11' }))
          .status,
      ).toBe(200);
      expectError(
        await analyzeRequest({ start: '2026-10-05', end: '2026-10-10' }),
        400,
        /pelo menos 7 dias.*6 dias/,
      );
      expectError(
        await analyzeRequest({ start: '2026-10-05', end: '2026-10-05' }),
        400,
        /pelo menos 7 dias/,
      );
    });

    it('recusa datas invertidas, inválidas, ausentes e período acima de 366 dias', async () => {
      expectError(
        await analyzeRequest({ start: '2026-10-11', end: '2026-10-05' }),
        400,
        /não pode ser depois/,
      );
      expectError(
        await analyzeRequest({ start: '2026-02-30', end: '2026-10-05' }),
        400,
        /Informe/,
      );
      expectError(
        await analyzeRequest({ start: '2026-01-01', end: '2027-01-02' }),
        400,
        /no máximo 366/,
      );
      const semDatas = await api().get(
        `/performance?operator_id=${ana.id}&product_id=${produto.id}&step_template_id=${montagem.id}&variation=all`,
      );
      expectError(semDatas, 400, /Informe a data inicial e a data final/);
    });

    it('recusa ids inválidos ou inexistentes', async () => {
      expectError(
        await analyzeRequest({ operator_id: 0 }),
        400,
        /Operador inválido/,
      );
      expectError(
        await analyzeRequest({ product_id: 1.5 }),
        400,
        /Produto inválido/,
      );
      expectError(
        await analyzeRequest({ operator_id: 9999 }),
        404,
        /Operador não encontrado/,
      );
      expectError(
        await analyzeRequest({ product_id: 9999 }),
        404,
        /Produto não encontrado/,
      );
      expectError(
        await analyzeRequest({ step_template_id: 9999 }),
        404,
        /Etapa não encontrada/,
      );
    });

    it('recusa variação inexistente, mal formada ou de outra etapa', async () => {
      expectError(
        await analyzeRequest({ variation: 9999 }),
        404,
        /Variação não encontrada/,
      );
      expectError(
        await analyzeRequest({ variation: 'abc' }),
        400,
        /Variação inválid/,
      );
      expectError(
        await analyzeRequest({
          step_template_id: montagem.id,
          variation: cabos,
        }),
        400,
        /não pertence à etapa Montagem/,
      );
    });

    it('não analisa operador de outra filial', async () => {
      await register(ana.id, '2026-10-05', [[B1, 40, 38]]);
      expectError(
        await analyzeRequest({}, { role: 'manager', branchId: 2 }),
        404,
        /Operador não encontrado/,
      );
    });
  });
});
