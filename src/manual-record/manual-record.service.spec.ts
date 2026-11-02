import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { ManualRecordService } from './manual-record.service';

describe('ManualRecordService', () => {
  let service: ManualRecordService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ManualRecordService,
        { provide: PrismaService, useValue: {} },
      ],
    }).compile();

    service = module.get<ManualRecordService>(ManualRecordService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
