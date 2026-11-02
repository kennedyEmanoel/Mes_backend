-- DropIndex
DROP INDEX "step_templates_name_key";

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "description" VARCHAR(300),
ADD COLUMN     "normalized_name" TEXT,
ADD COLUMN     "normalized_version" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "step_templates" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "normalized_name" TEXT,
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Backfill: mesma regra de normalizeText (src/common/utils/text.util.ts)
CREATE FUNCTION pg_temp.normalize_text(value TEXT) RETURNS TEXT AS $$
  SELECT btrim(regexp_replace(
    translate(lower(value), 'áàâãäåéèêëíìîïóòôõöúùûüçñýÿ', 'aaaaaaeeeeiiiiooooouuuucnyy'),
    '\s+', ' ', 'g'))
$$ LANGUAGE sql IMMUTABLE;

UPDATE "products" SET
  "normalized_name" = pg_temp.normalize_text("commercial_name"),
  "normalized_version" = pg_temp.normalize_text(coalesce("version", ''));

UPDATE "step_templates" SET "normalized_name" = pg_temp.normalize_text("name");

ALTER TABLE "products" ALTER COLUMN "normalized_name" SET NOT NULL;
ALTER TABLE "step_templates" ALTER COLUMN "normalized_name" SET NOT NULL;

-- CreateTable
CREATE TABLE "operators" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "normalized_name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "branchId" INTEGER NOT NULL,
    "userId" INTEGER,

    CONSTRAINT "operators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "step_variations" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "normalized_name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "stepTemplateId" INTEGER NOT NULL,

    CONSTRAINT "step_variations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "time_slots" (
    "id" SERIAL NOT NULL,
    "start_time" VARCHAR(5) NOT NULL,
    "end_time" VARCHAR(5) NOT NULL,
    "weekdays" INTEGER[],
    "order_index" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "time_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "production_cards" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "default_hourly_target" INTEGER NOT NULL DEFAULT 40,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "branchId" INTEGER NOT NULL,
    "productId" INTEGER NOT NULL,
    "stepTemplateId" INTEGER NOT NULL,
    "variationId" INTEGER,

    CONSTRAINT "production_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "card_operators" (
    "id" SERIAL NOT NULL,
    "order_index" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cardId" INTEGER NOT NULL,
    "operatorId" INTEGER NOT NULL,

    CONSTRAINT "card_operators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hourly_records" (
    "id" SERIAL NOT NULL,
    "time_slot" VARCHAR(20) NOT NULL,
    "target" INTEGER NOT NULL,
    "produced" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "cardOperatorId" INTEGER NOT NULL,

    CONSTRAINT "hourly_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "operators_userId_key" ON "operators"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "operators_branchId_normalized_name_key" ON "operators"("branchId", "normalized_name");

-- CreateIndex
CREATE UNIQUE INDEX "step_variations_stepTemplateId_normalized_name_key" ON "step_variations"("stepTemplateId", "normalized_name");

-- CreateIndex
CREATE UNIQUE INDEX "time_slots_start_time_end_time_key" ON "time_slots"("start_time", "end_time");

-- CreateIndex (NULLS NOT DISTINCT: só um cartão sem variação por chave; o Prisma não representa isso no schema)
CREATE UNIQUE INDEX "production_cards_branchId_date_productId_stepTemplateId_var_key" ON "production_cards"("branchId", "date", "productId", "stepTemplateId", "variationId") NULLS NOT DISTINCT;

-- CreateIndex
CREATE UNIQUE INDEX "card_operators_cardId_operatorId_key" ON "card_operators"("cardId", "operatorId");

-- CreateIndex
CREATE UNIQUE INDEX "hourly_records_cardOperatorId_time_slot_key" ON "hourly_records"("cardOperatorId", "time_slot");

-- CreateIndex
CREATE UNIQUE INDEX "products_normalized_name_normalized_version_key" ON "products"("normalized_name", "normalized_version");

-- CreateIndex
CREATE UNIQUE INDEX "step_templates_normalized_name_key" ON "step_templates"("normalized_name");

-- AddForeignKey
ALTER TABLE "operators" ADD CONSTRAINT "operators_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operators" ADD CONSTRAINT "operators_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "step_variations" ADD CONSTRAINT "step_variations_stepTemplateId_fkey" FOREIGN KEY ("stepTemplateId") REFERENCES "step_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_cards" ADD CONSTRAINT "production_cards_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_cards" ADD CONSTRAINT "production_cards_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_cards" ADD CONSTRAINT "production_cards_stepTemplateId_fkey" FOREIGN KEY ("stepTemplateId") REFERENCES "step_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "production_cards" ADD CONSTRAINT "production_cards_variationId_fkey" FOREIGN KEY ("variationId") REFERENCES "step_variations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_operators" ADD CONSTRAINT "card_operators_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "production_cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_operators" ADD CONSTRAINT "card_operators_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "operators"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hourly_records" ADD CONSTRAINT "hourly_records_cardOperatorId_fkey" FOREIGN KEY ("cardOperatorId") REFERENCES "card_operators"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Check constraints (fora do schema Prisma)
ALTER TABLE "production_cards" ADD CONSTRAINT "production_cards_default_hourly_target_check" CHECK ("default_hourly_target" >= 0);

ALTER TABLE "hourly_records" ADD CONSTRAINT "hourly_records_target_check" CHECK ("target" >= 0),
ADD CONSTRAINT "hourly_records_produced_check" CHECK ("produced" >= 0);

ALTER TABLE "time_slots" ADD CONSTRAINT "time_slots_format_check" CHECK ("start_time" ~ '^([01]\d|2[0-3]):[0-5]\d$' AND "end_time" ~ '^([01]\d|2[0-3]):[0-5]\d$'),
ADD CONSTRAINT "time_slots_order_check" CHECK ("start_time" < "end_time"),
ADD CONSTRAINT "time_slots_weekdays_check" CHECK ("weekdays" IS NOT NULL AND cardinality("weekdays") > 0 AND "weekdays" <@ ARRAY[1, 2, 3, 4, 5, 6, 7]);

