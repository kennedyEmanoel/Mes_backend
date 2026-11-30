import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { BranchesService } from './branches.service';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';
import { ParseIdPipe } from '../common/pipes/parse-id.pipe';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';

// Todas as telas buscam a lista de filiais; pelo BFF tudo chega do mesmo IP, então o limite
// global por IP valeria para todos os usuários juntos (mesmo motivo dos módulos de produção).
@SkipThrottle()
@Controller('branches')
export class BranchesController {
  constructor(private readonly branchesService: BranchesService) {}

  /** Pública (só id e nome): o autocadastro precisa da lista antes de existir login. */
  @Public()
  @Get()
  findAll() {
    return this.branchesService.findAll();
  }

  @Get('mine')
  findMine(@CurrentUser() currentUser: AuthenticatedUser) {
    return this.branchesService.findMine(currentUser);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.branchesService.findOne(id, currentUser);
  }

  @Roles('manager', 'director', 'admin')
  @Post()
  create(
    @Body() dto: CreateBranchDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.branchesService.create(dto, currentUser);
  }

  @Roles('manager', 'director', 'admin')
  @Patch(':id')
  update(
    @Param('id', ParseIdPipe) id: number,
    @Body() dto: UpdateBranchDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.branchesService.update(id, dto, currentUser);
  }

  @Roles('manager', 'director', 'admin')
  @Delete(':id')
  remove(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.branchesService.remove(id, currentUser);
  }
}
