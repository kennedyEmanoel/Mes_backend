/**
 * Dados de demonstração: filiais, produtos, etapas, ordens de produção, operadores e cartões de
 * produção das últimas semanas, para ver o controle, os painéis de TV e a análise funcionando.
 *
 *   npm run seed:demo
 *
 * Pode rodar de novo quando quiser: os cadastros são atualizados (não duplicam) e os cartões das
 * filiais de demonstração são recriados, de hoje para trás. Não mexe em nada fora dessas filiais.
 * Senha de todos os usuários de demonstração: demo1234.
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { normalizeText } from '../src/common/utils/text.util';
import {
  addDays,
  isoToDate,
  isoWeekday,
  localToday,
} from '../src/common/utils/date.util';
import { slotLabel } from '../src/time-slots/time-slots.util';
import { OperatorsService } from '../src/operators/operators.service';
import type { PrismaService } from '../src/prisma/prisma.service';

const PASSWORD = 'demo1234';
const WORKDAYS = 20; // ~4 semanas: a análise exige pelo menos 7 dias
const DEFAULT_HOURLY_TARGET = 40;

const BRANCHES = ['Filial 1', 'Filial 2', 'Filial 3'];
const PRODUCTS = ['Produto 1', 'Produto 2', 'Produto 3'];
const STEPS: [name: string, variations: string[]][] = [
  ['Etapa 1', []],
  ['Etapa 2', []],
  ['Etapa 3', ['Variação A', 'Variação B']],
];

interface Named {
  id: number;
  name: string;
}

/** "Perfil" de cada operador (fração da meta que costuma produzir), para a análise ter o que mostrar. */
interface OperatorProfile {
  name: string;
  branch: string;
  efficiency: number;
  /** Quanto a eficiência sobe do dia mais antigo até hoje. */
  trend?: number;
  /** Multiplicador da eficiência nas faixas da tarde. */
  afterLunch?: number;
}

const OPERATORS: OperatorProfile[] = [
  { name: 'Operador 1', branch: 'Filial 1', efficiency: 1.06 }, // acima da meta
  { name: 'Operador 2', branch: 'Filial 1', efficiency: 0.93 },
  { name: 'Operador 3', branch: 'Filial 1', efficiency: 0.72 }, // abaixo: aparece nos pontos críticos
  { name: 'Operador 4', branch: 'Filial 1', efficiency: 0.98 },
  { name: 'Operador 5', branch: 'Filial 2', efficiency: 0.78, trend: 0.28 }, // melhora semana a semana
  { name: 'Operador 6', branch: 'Filial 2', efficiency: 1.02, afterLunch: 0.7 }, // cai depois do almoço
];

/** Cartões de cada dia útil (weekdays: 1 = segunda … 5 = sexta). */
const DAILY_CARDS = [
  {
    branch: 'Filial 1',
    product: 'Produto 1',
    step: 'Etapa 1',
    weekdays: [1, 2, 3, 4],
    operators: ['Operador 1', 'Operador 2'],
  },
  {
    branch: 'Filial 1',
    product: 'Produto 3',
    step: 'Etapa 1',
    weekdays: [5],
    operators: ['Operador 1', 'Operador 2'],
  },
  {
    branch: 'Filial 1',
    product: 'Produto 1',
    step: 'Etapa 2',
    weekdays: [1, 2, 3, 4, 5],
    operators: ['Operador 3', 'Operador 4'],
  },
  {
    branch: 'Filial 2',
    product: 'Produto 2',
    step: 'Etapa 3',
    variation: 'Variação A',
    weekdays: [1, 2, 3],
    operators: ['Operador 5', 'Operador 6'],
  },
  {
    branch: 'Filial 2',
    product: 'Produto 2',
    step: 'Etapa 3',
    variation: 'Variação B',
    weekdays: [4, 5],
    operators: ['Operador 5', 'Operador 6'],
  },
];

const ORDERS = [
  {
    opNumber: 'OP-DEMO-001',
    branch: 'Filial 1',
    product: 'Produto 1',
    target: 2000,
    status: 'Em andamento',
    start: -27,
    end: 7,
    steps: [
      ['Etapa 1', ['Operador 1', 'Operador 2']],
      ['Etapa 2', ['Operador 3', 'Operador 4']],
      ['Etapa 3', []],
    ],
  },
  {
    opNumber: 'OP-DEMO-002',
    branch: 'Filial 2',
    product: 'Produto 2',
    target: 800,
    status: 'Aberta',
    start: 3,
    end: 20,
    steps: [
      ['Etapa 1', ['Operador 5']],
      ['Etapa 3', ['Operador 6']],
    ],
  },
  {
    opNumber: 'OP-DEMO-003',
    branch: 'Filial 1',
    product: 'Produto 3',
    target: 500,
    status: 'Concluída',
    start: -40,
    end: -30,
    steps: [
      ['Etapa 1', ['Operador 1']],
      ['Etapa 2', ['Operador 4']],
    ],
  },
] as const;

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

/** Número entre 0 e 1 sempre igual para o mesmo texto: os dados mudam pouco entre execuções. */
function random(seed: string): number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let t = (h += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function minutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Os últimos WORKDAYS dias úteis, do mais antigo para hoje. */
function workdays(today: string): string[] {
  const days: string[] = [];
  for (let date = today; days.length < WORKDAYS; date = addDays(date, -1)) {
    if (isoWeekday(date) <= 5) days.unshift(date);
  }
  return days;
}

function byName<T extends { name: string }>(items: T[], name: string): T {
  const item = items.find((x) => x.name === name);
  if (!item) throw new Error(`Não encontrado: ${name}`);
  return item;
}

async function seedCatalog() {
  const branches: Named[] = [];
  for (const name of BRANCHES) {
    branches.push(
      await prisma.branch.upsert({
        where: { name },
        create: { name },
        update: {},
      }),
    );
  }

  const products: Named[] = [];
  for (const [index, name] of PRODUCTS.entries()) {
    const normalized = {
      normalizedName: normalizeText(name),
      normalizedVersion: '',
    };
    const product = await prisma.product.upsert({
      where: { normalizedName_normalizedVersion: normalized },
      create: {
        ...normalized,
        commercialName: name,
        sku: `DEMO-00${index + 1}`,
        description: `Produto de demonstração ${index + 1}`,
      },
      update: { active: true },
    });
    products.push({ id: product.id, name });
  }

  const steps: (Named & { variations: Named[] })[] = [];
  for (const [name, variationNames] of STEPS) {
    const step = await prisma.stepTemplate.upsert({
      where: { normalizedName: normalizeText(name) },
      create: { name, normalizedName: normalizeText(name) },
      update: { active: true },
    });
    const variations: Named[] = [];
    for (const variation of variationNames) {
      const normalizedName = normalizeText(variation);
      variations.push(
        await prisma.stepVariation.upsert({
          where: {
            stepTemplateId_normalizedName: {
              stepTemplateId: step.id,
              normalizedName,
            },
          },
          create: { name: variation, normalizedName, stepTemplateId: step.id },
          update: { active: true },
        }),
      );
    }
    steps.push({ id: step.id, name, variations });
  }

  return { branches, products, steps };
}

/** Usuários com cargo Operador; o operador ligado a cada um sai da mesma regra que a tela Admin usa. */
async function seedOperators(branches: { id: number; name: string }[]) {
  const password = await bcrypt.hash(PASSWORD, 10);
  const sync = new OperatorsService(prisma as unknown as PrismaService);
  const users: (OperatorProfile & { userId: number; operatorId: number })[] =
    [];

  for (const [index, op] of OPERATORS.entries()) {
    const branchId = byName(branches, op.branch).id;
    const user = await prisma.user.upsert({
      where: { email: `operador${index + 1}@demo.local` },
      create: {
        name: op.name,
        role: 'operator',
        email: `operador${index + 1}@demo.local`,
        password,
        registrationNumber: `DEMO0${index + 1}`,
        branchId,
      },
      update: { name: op.name, role: 'operator', branchId },
      omit: { password: true },
    });
    await sync.syncWithUser(prisma, user);
    const operator = await prisma.operator.findUniqueOrThrow({
      where: { userId: user.id },
    });
    users.push({ ...op, userId: user.id, operatorId: operator.id });
  }
  return users;
}

async function seedOrders(
  catalog: Awaited<ReturnType<typeof seedCatalog>>,
  operators: Awaited<ReturnType<typeof seedOperators>>,
  today: string,
) {
  for (const order of ORDERS) {
    const data = {
      branchId: byName(catalog.branches, order.branch).id,
      productId: byName(catalog.products, order.product).id,
      targetQuantity: order.target,
      status: order.status,
      startDate: isoToDate(addDays(today, order.start)),
      estimatedEndDate: isoToDate(addDays(today, order.end)),
    };
    const saved = await prisma.productionOrder.upsert({
      where: { opNumber: order.opNumber },
      create: { opNumber: order.opNumber, ...data },
      update: data,
    });
    // As etapas da OP são recriadas (as atribuições caem junto, em cascata).
    await prisma.step.deleteMany({ where: { productionOrderId: saved.id } });
    for (const [orderIndex, [stepName, assigned]] of order.steps.entries()) {
      await prisma.step.create({
        data: {
          productionOrderId: saved.id,
          stepTemplateId: byName(catalog.steps, stepName).id,
          orderIndex: orderIndex + 1,
          targetQuantity: order.target,
          assignments: {
            create: assigned.map((name: string) => ({
              userId: byName(operators, name).userId,
            })),
          },
        },
      });
    }
  }
}

async function seedCards(
  catalog: Awaited<ReturnType<typeof seedCatalog>>,
  operators: Awaited<ReturnType<typeof seedOperators>>,
  today: string,
) {
  const branchIds = catalog.branches.map((b) => b.id);
  await prisma.productionCard.deleteMany({
    where: { branchId: { in: branchIds } },
  });

  const slots = await prisma.timeSlot.findMany({
    where: { active: true },
    orderBy: { orderIndex: 'asc' },
  });
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const days = workdays(today);
  let cards = 0;
  let records = 0;

  for (const [dayIndex, date] of days.entries()) {
    const weekday = isoWeekday(date);
    const progress = dayIndex / (days.length - 1); // 0 no dia mais antigo, 1 hoje
    // Hoje só tem lançamento das faixas que já terminaram.
    const daySlots = slots.filter(
      (slot) =>
        slot.weekdays.includes(weekday) &&
        (date !== today || minutes(slot.end) <= nowMinutes),
    );

    for (const plan of DAILY_CARDS.filter((c) =>
      c.weekdays.includes(weekday),
    )) {
      const step = byName(catalog.steps, plan.step);
      await prisma.productionCard.create({
        data: {
          date: isoToDate(date),
          defaultHourlyTarget: DEFAULT_HOURLY_TARGET,
          branchId: byName(catalog.branches, plan.branch).id,
          productId: byName(catalog.products, plan.product).id,
          stepTemplateId: step.id,
          variationId: plan.variation
            ? byName(step.variations, plan.variation).id
            : null,
          operators: {
            create: plan.operators.map((name, orderIndex) => {
              const op = byName(operators, name);
              return {
                operatorId: op.operatorId,
                orderIndex: orderIndex + 1,
                records: {
                  createMany: {
                    data: daySlots.map((slot) => {
                      // Meta proporcional à duração da faixa (a das 07:12 tem 48 min).
                      const target = Math.round(
                        (DEFAULT_HOURLY_TARGET *
                          (minutes(slot.end) - minutes(slot.start))) /
                          60,
                      );
                      const noise = random(`${date}|${name}|${slot.start}`);
                      let efficiency =
                        op.efficiency + (op.trend ?? 0) * progress;
                      if (
                        op.afterLunch !== undefined &&
                        minutes(slot.start) >= 13 * 60
                      ) {
                        efficiency *= op.afterLunch;
                      }
                      if (noise < 0.04) efficiency *= 0.45; // uma parada de vez em quando
                      const produced = Math.max(
                        0,
                        Math.round(target * efficiency * (0.9 + 0.2 * noise)),
                      );
                      records += 1;
                      return { timeSlot: slotLabel(slot), target, produced };
                    }),
                  },
                },
              };
            }),
          },
        },
      });
      cards += 1;
    }
  }
  return { cards, records, from: days[0], to: days[days.length - 1] };
}

async function main() {
  const today = localToday();
  const catalog = await seedCatalog();
  const operators = await seedOperators(catalog.branches);
  await seedOrders(catalog, operators, today);
  const result = await seedCards(catalog, operators, today);

  console.log('Dados de demonstração prontos:');
  console.log(`  filiais:   ${BRANCHES.join(', ')}`);
  console.log(`  produtos:  ${PRODUCTS.join(', ')}`);
  console.log(
    `  etapas:    ${STEPS.map(([n]) => n).join(', ')} (Etapa 3 com Variação A e B)`,
  );
  console.log(`  ordens:    ${ORDERS.map((o) => o.opNumber).join(', ')}`);
  console.log(
    `  usuários:  operador1@demo.local … operador6@demo.local (senha ${PASSWORD})`,
  );
  console.log(
    `  cartões:   ${result.cards}, com ${result.records} lançamentos, de ${result.from} a ${result.to}`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
