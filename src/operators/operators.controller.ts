import { Controller, Get, Param, Query } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { OperatorsService } from './operators.service';
import { ListOperatorsQueryDto } from './dto/list-operators-query.dto';
import { ParseIdPipe } from '../common/pipes/parse-id.pipe';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';

// Só leitura: operadores são criados e atualizados a partir dos usuários (UsersService).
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
}
