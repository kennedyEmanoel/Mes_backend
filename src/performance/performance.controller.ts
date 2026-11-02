import { Controller, Get, Query } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { PerformanceService } from './performance.service';
import { PerformanceQueryDto } from './dto/performance-query.dto';
import { BranchQueryDto } from '../common/dto/branch-query.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';

@SkipThrottle()
@Controller('performance')
export class PerformanceController {
  constructor(private readonly performanceService: PerformanceService) {}

  @Get('options')
  options(
    @Query() query: BranchQueryDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.performanceService.options(query, currentUser);
  }

  @Get()
  analyze(
    @Query() query: PerformanceQueryDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.performanceService.analyze(query, currentUser);
  }
}
