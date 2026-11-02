import 'dotenv/config';
import { execSync } from 'child_process';
import { Client } from 'pg';
import { PrismaService } from '../../src/prisma/prisma.service';
import { normalizeText } from '../../src/common/utils/text.util';
import {
  DEFAULT_TIME_SLOTS,
  DEFAULT_WEEKDAYS,
} from '../../src/time-slots/default-time-slots';

const STEP_TEMPLATES: [string, string[]][] = [
  ['Montagem', []],
  ['Soldagem', ['Cabos', 'Retrabalho']],
  ['Revisão', []],
  ['Gravação', ['Firmware', 'IMEI', 'Serial']],
];

export function testDatabaseUrl(): string {
  const explicit = process.env.TEST_DATABASE_URL;
  const url = new URL(explicit ?? process.env.DATABASE_URL ?? '');
  if (!explicit) {
    url.pathname = '/mes_test';
  }
  if (!/^\/\w+_test$/.test(url.pathname)) {
    throw new Error(
      `Banco de teste precisa terminar em "_test": ${url.pathname}`,
    );
  }
  return url.toString();
}

export async function prepareTestDatabase() {
  const url = new URL(testDatabaseUrl());
  const database = url.pathname.slice(1);
  const admin = new URL(url);
  admin.pathname = '/postgres';

  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  const { rowCount } = await client.query(
    'SELECT 1 FROM pg_database WHERE datname = $1',
    [database],
  );
  if (!rowCount) {
    await client.query(`CREATE DATABASE "${database}"`);
  }
  await client.end();

  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: url.toString() },
    stdio: 'ignore',
  });
}

export async function resetDatabase(prisma: PrismaService) {
  await prisma.$executeRawUnsafe(
    'TRUNCATE branches, users, products, step_templates, operators, production_orders, time_slots RESTART IDENTITY CASCADE',
  );
  await prisma.branch.createMany({
    data: [{ name: 'Matriz' }, { name: 'Filial 2' }],
  });
  await prisma.timeSlot.createMany({
    data: DEFAULT_TIME_SLOTS.map(([start, end], orderIndex) => ({
      start,
      end,
      weekdays: DEFAULT_WEEKDAYS,
      orderIndex,
    })),
  });
  for (const [name, variations] of STEP_TEMPLATES) {
    await prisma.stepTemplate.create({
      data: {
        name,
        normalizedName: normalizeText(name),
        variations: {
          create: variations.map((variation) => ({
            name: variation,
            normalizedName: normalizeText(variation),
          })),
        },
      },
    });
  }
}
