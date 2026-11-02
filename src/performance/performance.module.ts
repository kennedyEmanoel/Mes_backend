import { Module } from '@nestjs/common';
import { TimeSlotsModule } from '../time-slots/time-slots.module';
import { PerformanceService } from './performance.service';
import { PerformanceController } from './performance.controller';

@Module({
  imports: [TimeSlotsModule],
  controllers: [PerformanceController],
  providers: [PerformanceService],
})
export class PerformanceModule {}
