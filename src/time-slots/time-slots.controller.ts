import { Controller, Get, Query } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { TimeSlotsService } from './time-slots.service';
import { TimeSlotsQueryDto } from './dto/time-slots-query.dto';

@SkipThrottle()
@Controller('time-slots')
export class TimeSlotsController {
  constructor(private readonly timeSlotsService: TimeSlotsService) {}

  @Get()
  find(@Query() query: TimeSlotsQueryDto) {
    return this.timeSlotsService.find(query.date);
  }
}
