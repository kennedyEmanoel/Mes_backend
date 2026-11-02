import { Module } from '@nestjs/common';
import { StepVariationsService } from './step-variations.service';
import { StepVariationsController } from './step-variations.controller';

@Module({
  controllers: [StepVariationsController],
  providers: [StepVariationsService],
})
export class StepVariationsModule {}
