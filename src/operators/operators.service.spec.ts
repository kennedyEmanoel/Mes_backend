import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { OperatorSource, OperatorsService } from './operators.service';

describe('OperatorsService.syncWithUser', () => {
  const service = new OperatorsService({} as PrismaService);
  let upsert: jest.Mock;
  let updateMany: jest.Mock;
  let db: Prisma.TransactionClient;

  const user = (extra: Partial<OperatorSource> = {}): OperatorSource => ({
    id: 7,
    name: '  maria   da silva ',
    role: 'operator',
    branchId: 2,
    ...extra,
  });

  beforeEach(() => {
    upsert = jest.fn();
    updateMany = jest.fn();
    db = {
      operator: { upsert, updateMany },
    } as unknown as Prisma.TransactionClient;
  });

  it('usuário com cargo operador e filial: cria ou atualiza o operador ativo, em maiúsculas', async () => {
    await service.syncWithUser(db, user());

    const data = { name: 'MARIA DA SILVA', branchId: 2, active: true };
    expect(upsert).toHaveBeenCalledWith({
      where: { userId: 7 },
      create: { ...data, userId: 7 },
      update: data,
    });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it.each([
    ['outro cargo', { role: 'manager' }],
    ['operador sem filial', { branchId: null }],
  ])('%s: deixa o operador dele inativo, sem apagar', async (_, extra) => {
    await service.syncWithUser(db, user(extra));

    expect(updateMany).toHaveBeenCalledWith({
      where: { userId: 7 },
      data: { active: false },
    });
    expect(upsert).not.toHaveBeenCalled();
  });
});
