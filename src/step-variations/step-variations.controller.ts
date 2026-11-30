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
import { StepVariationsService } from './step-variations.service';
import { CreateStepVariationDto } from './dto/create-step-variation.dto';
import { UpdateStepVariationDto } from './dto/update-step-variation.dto';
import { ListStepVariationsQueryDto } from './dto/list-step-variations-query.dto';
import { SetActiveDto } from '../common/dto/set-active.dto';
import { ParseIdPipe } from '../common/pipes/parse-id.pipe';
import { Roles } from '../auth/decorators/roles.decorator';

@SkipThrottle()
@Controller('step-variations')
export class StepVariationsController {
  constructor(private readonly stepVariationsService: StepVariationsService) {}

  @Get()
  findAll(@Query() query: ListStepVariationsQueryDto) {
    return this.stepVariationsService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseIdPipe) id: number) {
    return this.stepVariationsService.findOne(id);
  }

  @Get(':id/impact')
  impact(@Param('id', ParseIdPipe) id: number) {
    return this.stepVariationsService.impact(id);
  }

  @Roles('manager', 'analyst', 'director', 'admin')
  @Post()
  create(@Body() createStepVariationDto: CreateStepVariationDto) {
    return this.stepVariationsService.create(createStepVariationDto);
  }

  @Roles('manager', 'analyst', 'director', 'admin')
  @Patch(':id')
  update(
    @Param('id', ParseIdPipe) id: number,
    @Body() updateStepVariationDto: UpdateStepVariationDto,
  ) {
    return this.stepVariationsService.update(id, updateStepVariationDto);
  }

  @Roles('manager', 'analyst', 'director', 'admin')
  @Patch(':id/active')
  setActive(
    @Param('id', ParseIdPipe) id: number,
    @Body() { active }: SetActiveDto,
  ) {
    return this.stepVariationsService.setActive(id, active);
  }

  @Roles('manager', 'director', 'admin')
  @Delete(':id')
  remove(@Param('id', ParseIdPipe) id: number) {
    return this.stepVariationsService.remove(id);
  }
}
