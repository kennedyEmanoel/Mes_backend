import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { SkipThrottle } from '@nestjs/throttler';
import { ProductionCardsService } from './production-cards.service';
import { OpenCardDto } from './dto/open-card.dto';
import { FindCardQueryDto } from './dto/find-card-query.dto';
import { UpdateDefaultTargetDto } from './dto/update-default-target.dto';
import { AddOperatorDto } from './dto/add-operator.dto';
import { UpsertRecordDto } from './dto/upsert-record.dto';
import { DaysQueryDto } from './dto/days-query.dto';
import { DayCardsQueryDto } from './dto/day-cards-query.dto';
import { BranchQueryDto } from '../common/dto/branch-query.dto';
import { ParseIdPipe } from '../common/pipes/parse-id.pipe';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';

@SkipThrottle()
@Controller('production-cards')
export class ProductionCardsController {
  constructor(
    private readonly productionCardsService: ProductionCardsService,
  ) {}

  @Roles('manager', 'analyst', 'director', 'admin')
  @Post()
  async open(
    @Body() openCardDto: OpenCardDto,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.productionCardsService.open(
      openCardDto,
      currentUser,
    );
    res.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return result;
  }

  @Get()
  find(
    @Query() query: FindCardQueryDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.productionCardsService.find(query, currentUser);
  }

  @Get('options')
  options(
    @Query() query: BranchQueryDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.productionCardsService.options(query, currentUser);
  }

  @Get('days')
  days(
    @Query() query: DaysQueryDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.productionCardsService.days(query, currentUser);
  }

  @Get('day')
  dayCards(
    @Query() query: DayCardsQueryDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.productionCardsService.dayCards(query, currentUser);
  }

  @Roles('manager', 'analyst', 'director', 'admin')
  @Delete('operators/:cardOperatorId')
  removeOperator(
    @Param('cardOperatorId', ParseIdPipe) cardOperatorId: number,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.productionCardsService.removeOperator(
      cardOperatorId,
      currentUser,
    );
  }

  @Roles('manager', 'analyst', 'director', 'admin')
  @Put('operators/:cardOperatorId/records')
  upsertRecord(
    @Param('cardOperatorId', ParseIdPipe) cardOperatorId: number,
    @Body() upsertRecordDto: UpsertRecordDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.productionCardsService.upsertRecord(
      cardOperatorId,
      upsertRecordDto,
      currentUser,
    );
  }

  @Get(':id')
  findOne(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.productionCardsService.findOne(id, currentUser);
  }

  @Get(':id/impact')
  impact(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.productionCardsService.impact(id, currentUser);
  }

  @Roles('manager', 'analyst', 'director', 'admin')
  @Patch(':id/default-target')
  updateDefaultTarget(
    @Param('id', ParseIdPipe) id: number,
    @Body() updateDefaultTargetDto: UpdateDefaultTargetDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.productionCardsService.updateDefaultTarget(
      id,
      updateDefaultTargetDto,
      currentUser,
    );
  }

  @Roles('manager', 'analyst', 'director', 'admin')
  @Post(':id/operators')
  async addOperator(
    @Param('id', ParseIdPipe) id: number,
    @Body() addOperatorDto: AddOperatorDto,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.productionCardsService.addOperator(
      id,
      addOperatorDto,
      currentUser,
    );
    res.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return result;
  }

  @Roles('manager', 'director', 'admin')
  @Delete(':id')
  remove(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.productionCardsService.remove(id, currentUser);
  }
}
