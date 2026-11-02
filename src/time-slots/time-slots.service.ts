import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { slotLabel, slotsForDate } from './time-slots.util';

@Injectable()
export class TimeSlotsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Faixas ativas; com `date`, só as que valem no dia da semana dessa data. */
  async find(date?: string) {
    const slots = await this.prisma.timeSlot.findMany({
      where: { active: true },
      orderBy: [{ orderIndex: 'asc' }, { start: 'asc' }],
      select: {
        id: true,
        start: true,
        end: true,
        weekdays: true,
        orderIndex: true,
      },
    });
    return (date ? slotsForDate(slots, date) : slots).map((slot) => ({
      ...slot,
      label: slotLabel(slot),
    }));
  }
}
