import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { OperatorsService } from './operators.service';
import { CreateOperatorDto } from './dto/create-operator.dto';
import { UpdateOperatorDto } from './dto/update-operator.dto';
import { ListOperatorsQueryDto } from './dto/list-operators-query.dto';
import { SetActiveDto } from '../common/dto/set-active.dto';
import { ParseIdPipe } from '../common/pipes/parse-id.pipe';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';

@SkipThrottle()
@Controller('operators')
export class OperatorsController {
  constructor(private readonly operatorsService: OperatorsService) {}

  @Get()
  findAll(
    @Query() query: ListOperatorsQueryDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.operatorsService.findAll(query, currentUser);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.operatorsService.findOne(id, currentUser);
  }

  @Get(':id/impact')
  impact(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.operatorsService.impact(id, currentUser);
  }

  @Roles('manager', 'analyst', 'admin')
  @Post()
  create(
    @Body() createOperatorDto: CreateOperatorDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.operatorsService.create(createOperatorDto, currentUser);
  }

  @Roles('manager', 'analyst', 'admin')
  @Patch(':id')
  update(
    @Param('id', ParseIdPipe) id: number,
    @Body() updateOperatorDto: UpdateOperatorDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.operatorsService.update(id, updateOperatorDto, currentUser);
  }

  @Roles('manager', 'analyst', 'admin')
  @Patch(':id/active')
  setActive(
    @Param('id', ParseIdPipe) id: number,
    @Body() { active }: SetActiveDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.operatorsService.setActive(id, active, currentUser);
  }

  @Roles('manager', 'admin')
  @Delete(':id')
  remove(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.operatorsService.remove(id, currentUser);
  }
}
