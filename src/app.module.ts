import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersModule } from './users/users.module';
import { StepsModule } from './steps/steps.module';
import { ProductionOrderModule } from './production-order/production-order.module';
import { ManualRecordModule } from './manual-record/manual-record.module';
import { BranchesModule } from './branches/branches.module';
import { ProductsModule } from './products/products.module';
import { StepTemplatesModule } from './step-templates/step-templates.module';
import { OperatorsModule } from './operators/operators.module';
import { StepVariationsModule } from './step-variations/step-variations.module';
import { TimeSlotsModule } from './time-slots/time-slots.module';
import { ProductionCardsModule } from './production-cards/production-cards.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { PerformanceModule } from './performance/performance.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 20 }]),
    PrismaModule,
    AuthModule,
    UsersModule,
    StepsModule,
    ProductionOrderModule,
    ManualRecordModule,
    BranchesModule,
    ProductsModule,
    StepTemplatesModule,
    OperatorsModule,
    StepVariationsModule,
    TimeSlotsModule,
    ProductionCardsModule,
    DashboardModule,
    PerformanceModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule {}
