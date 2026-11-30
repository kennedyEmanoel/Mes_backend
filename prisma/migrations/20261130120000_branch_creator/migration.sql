-- Filiais passam a ser cadastradas pela aplicação. Guarda quem criou cada uma: o gerente que cria
-- uma filial passa a cuidar dela, além da própria.

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "createdById" INTEGER;

-- AddForeignKey
ALTER TABLE "branches" ADD CONSTRAINT "branches_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
