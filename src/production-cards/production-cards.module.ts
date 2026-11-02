import { Module } from '@nestjs/common';
import { TimeSlotsModule } from '../time-slots/time-slots.module';
import { ProductionCardsService } from './production-cards.service';
import { ProductionCardsController } from './production-cards.controller';

@Module({
  imports: [TimeSlotsModule],
  controllers: [ProductionCardsController],
  providers: [ProductionCardsService],
  exports: [ProductionCardsService],
})
export class ProductionCardsModule {}
