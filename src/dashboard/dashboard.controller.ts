import { Controller, Get, Query } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { DashboardService } from './dashboard.service';
import { DashboardQueryDto } from './dto/dashboard-query.dto';
import { DashboardSummaryQueryDto } from './dto/dashboard-summary-query.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';

@SkipThrottle()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  get(
    @Query() query: DashboardQueryDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.dashboardService.get(query, currentUser);
  }

  @Get('summary')
  summary(
    @Query() query: DashboardSummaryQueryDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.dashboardService.summary(query, currentUser);
  }
}
