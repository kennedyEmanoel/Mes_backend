/**
 * Reset total da demonstração pública: APAGA TODOS OS DADOS do banco de DATABASE_URL e recria do
 * zero (seed.ts: admin, visitante, etapas e faixas de horário; seed-demo.ts: filiais, produtos,
 * ordens, operadores e 4 semanas de cartões). Desfaz tudo o que os visitantes fizeram.
 *
 *   npm run reset:demo -- --confirm=<host do banco>
 *
 * Trava de segurança: só roda se --confirm for exatamente o host de DATABASE_URL, para nunca
 * apagar outro banco por engano (o seu local ou um com dados reais). Sem ele, só mostra qual
 * banco seria apagado. A estrutura (tabelas e migrations) não é tocada, só os dados.
 */
import 'dotenv/config';
import { execSync } from 'child_process';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

function databaseHost(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL não definida.');
  return new URL(url).hostname;
}

function confirmedHost(): string | undefined {
  const arg = process.argv.find((a) => a.startsWith('--confirm='));
  return arg?.slice('--confirm='.length).trim();
}

async function wipeAllData(prisma: PrismaClient) {
  // Todas as tabelas do schema atual, menos o histórico de migrations do Prisma.
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;

  const list = tables.map((t) => `"${t.tablename}"`).join(', ');
  // RESTART IDENTITY volta os ids para 1; CASCADE resolve as chaves estrangeiras entre elas.
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`,
  );
  console.log(`Dados apagados: ${tables.length} tabelas.`);
}

async function main() {
  const host = databaseHost();
  if (confirmedHost() !== host) {
    console.error(
      `Recusado: isto APAGA TODOS OS DADOS do banco em "${host}".\n` +
        `Se é mesmo o banco da demonstração, rode de novo com --confirm=${host}`,
    );
    process.exitCode = 1;
    return;
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    await wipeAllData(prisma);
  } finally {
    await prisma.$disconnect();
  }

  // Os seeds rodam como processos separados (cada um abre e fecha a própria conexão) e herdam
  // as variáveis de ambiente deste processo.
  execSync('npx ts-node prisma/seed.ts', { stdio: 'inherit' });
  execSync('npx ts-node prisma/seed-demo.ts', { stdio: 'inherit' });
  console.log('Reset da demonstração concluído.');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
