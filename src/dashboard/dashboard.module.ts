import { Module } from '@nestjs/common';
import { ProductionCardsModule } from '../production-cards/production-cards.module';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';

@Module({
  imports: [ProductionCardsModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
