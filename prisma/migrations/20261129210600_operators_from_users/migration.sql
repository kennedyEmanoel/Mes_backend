-- Operadores passam a vir dos usuários com cargo "operator": cada um tem o seu operador ligado
-- por "userId". A identidade agora é o usuário, então o nome deixa de ser único por filial.

-- DropIndex
DROP INDEX "operators_branchId_normalized_name_key";

-- AlterTable
ALTER TABLE "operators" DROP COLUMN "normalized_name",
ALTER COLUMN "name" SET DATA TYPE TEXT;

-- Liga cada operador já cadastrado ao usuário "operator" de mesmo nome na mesma filial.
UPDATE "operators" o
SET "userId" = u."id", "active" = true
FROM "users" u
WHERE o."userId" IS NULL
  AND u."role" = 'operator'
  AND u."branchId" = o."branchId"
  AND upper(btrim(u."name")) = upper(btrim(o."name"))
  AND NOT EXISTS (SELECT 1 FROM "operators" x WHERE x."userId" = u."id");

-- Operadores sem usuário correspondente saem das listas; o histórico de produção deles continua.
UPDATE "operators" SET "active" = false WHERE "userId" IS NULL;

-- Todo usuário "operator" com filial ganha o seu operador.
INSERT INTO "operators" ("name", "active", "branchId", "userId", "created_at", "updated_at")
SELECT upper(btrim(u."name")), true, u."branchId", u."id", now(), now()
FROM "users" u
WHERE u."role" = 'operator'
  AND u."branchId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "operators" o WHERE o."userId" = u."id");
