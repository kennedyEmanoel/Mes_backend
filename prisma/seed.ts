import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { normalizeText } from '../src/common/utils/text.util';
import {
  DEFAULT_TIME_SLOTS,
  DEFAULT_WEEKDAYS,
} from '../src/time-slots/default-time-slots';

const SALT_ROUNDS = 10;
const REGISTRATION_NUMBER_LENGTH = 6;

const DEFAULT_STEP_TEMPLATES = ['Montagem', 'Soldagem', 'Revisão', 'Gravação'];

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function seedAdmin() {
  const adminCount = await prisma.user.count({ where: { role: 'admin' } });

  if (adminCount > 0) {
    console.log('An admin user already exists, skipping admin seed.');
    return;
  }

  const email = process.env.SEED_ADMIN_EMAIL ?? 'admin@mes.local';
  const password =
    process.env.SEED_ADMIN_PASSWORD ?? randomBytes(9).toString('base64url');
  const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
  const registrationNumber = randomBytes(REGISTRATION_NUMBER_LENGTH)
    .toString('hex')
    .slice(0, REGISTRATION_NUMBER_LENGTH)
    .toUpperCase();

  await prisma.user.create({
    data: {
      name: 'Administrador',
      role: 'admin',
      email,
      password: hashedPassword,
      registrationNumber,
    },
  });

  console.log('Seed admin user created:');
  console.log(`  email:    ${email}`);
  if (!process.env.SEED_ADMIN_PASSWORD) {
    console.log(`  password: ${password}`);
    console.log(
      '  (generated automatically — set SEED_ADMIN_PASSWORD to control this)',
    );
  }
}

/**
 * Conta de visitante da demonstração pública (perfil administrador): o frontend entra sozinho
 * com ela (DEV_AUTO_LOGIN_* na Vercel). Só é criada com SEED_VISITOR_EMAIL e
 * SEED_VISITOR_PASSWORD definidos. Rodar de novo restaura nome, perfil e senha, caso tenham mudado.
 * Ponha o e-mail dela em PROTECTED_USER_EMAILS para nenhum visitante conseguir apagá-la.
 */
async function seedVisitor() {
  const email = process.env.SEED_VISITOR_EMAIL;
  const password = process.env.SEED_VISITOR_PASSWORD;
  if (!email || !password) {
    console.log('SEED_VISITOR_EMAIL/PASSWORD not set, skipping visitor seed.');
    return;
  }

  const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
  const account = {
    name: 'Visitante',
    role: 'admin',
    password: hashedPassword,
    branchId: null,
  };
  await prisma.user.upsert({
    where: { email },
    create: {
      ...account,
      email,
      registrationNumber: randomBytes(REGISTRATION_NUMBER_LENGTH)
        .toString('hex')
        .slice(0, REGISTRATION_NUMBER_LENGTH)
        .toUpperCase(),
    },
    update: account,
  });
  console.log(`Visitor account ensured: ${email} (admin).`);
}

async function seedStepTemplates() {
  for (const name of DEFAULT_STEP_TEMPLATES) {
    const normalizedName = normalizeText(name);
    await prisma.stepTemplate.upsert({
      where: { normalizedName },
      create: { name, normalizedName },
      update: {},
    });
  }
  console.log(`Step templates ensured: ${DEFAULT_STEP_TEMPLATES.join(', ')}.`);
}

async function seedTimeSlots() {
  for (const [orderIndex, [start, end]] of DEFAULT_TIME_SLOTS.entries()) {
    await prisma.timeSlot.upsert({
      where: { start_end: { start, end } },
      create: { start, end, weekdays: DEFAULT_WEEKDAYS, orderIndex },
      update: {},
    });
  }
  console.log(`Time slots ensured: ${DEFAULT_TIME_SLOTS.length} (Mon–Fri).`);
}

async function main() {
  // O admin vem antes: seedAdmin pula se já existir algum administrador, e o visitante também é um.
  await seedAdmin();
  await seedVisitor();
  await seedStepTemplates();
  await seedTimeSlots();
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
