import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { OperatorsService } from '../operators/operators.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { UsersService } from './users.service';

const ADMIN: AuthenticatedUser = {
  userId: 1,
  registrationNumber: 'ADM001',
  role: 'admin',
  branchId: null,
  branchIds: null,
};

describe('UsersService', () => {
  let service: UsersService;
  let prisma: {
    user: { findFirst: jest.Mock };
    $transaction: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      user: { findFirst: jest.fn() },
      $transaction: jest.fn().mockResolvedValue({ id: 2 }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
        { provide: OperatorsService, useValue: {} },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  afterEach(() => {
    delete process.env.PROTECTED_USER_EMAILS;
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('contas protegidas (PROTECTED_USER_EMAILS)', () => {
    function targetWithEmail(email: string) {
      prisma.user.findFirst.mockResolvedValue({
        id: 2,
        email,
        role: 'admin',
        branchId: null,
      });
    }

    beforeEach(() => {
      process.env.PROTECTED_USER_EMAILS =
        'visitante@demo.local, dono@demo.local';
    });

    it('nem um administrador edita uma conta protegida', async () => {
      targetWithEmail('visitante@demo.local');

      await expect(
        service.update(2, { password: 'outra-senha' }, ADMIN),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('nem um administrador apaga uma conta protegida', async () => {
      targetWithEmail('dono@demo.local');

      await expect(service.remove(2, ADMIN)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('compara o e-mail sem diferenciar maiúsculas', async () => {
      targetWithEmail('Visitante@Demo.Local');

      await expect(service.remove(2, ADMIN)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('as demais contas continuam podendo ser apagadas', async () => {
      targetWithEmail('operador1@demo.local');

      await service.remove(2, ADMIN);
      expect(prisma.$transaction).toHaveBeenCalled();
    });

    it('sem a variável, nenhuma conta é protegida', async () => {
      delete process.env.PROTECTED_USER_EMAILS;
      targetWithEmail('visitante@demo.local');

      await service.remove(2, ADMIN);
      expect(prisma.$transaction).toHaveBeenCalled();
    });
  });
});
