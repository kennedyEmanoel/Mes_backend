import { testDatabaseUrl } from './test-db';

process.env.DATABASE_URL = testDatabaseUrl();
process.env.JWT_SECRET = 'e2e-secret';
// Fuso à frente de UTC: uma data @db.Date lida como hora local "volta" um dia e o teste acusa.
process.env.TZ = 'Asia/Tokyo';
