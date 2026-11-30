import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { StepTemplatesService } from './step-templates.service';
import { CreateStepTemplateDto } from './dto/create-step-template.dto';
import { UpdateStepTemplateDto } from './dto/update-step-template.dto';
import { IncludeInactiveQueryDto } from '../common/dto/include-inactive-query.dto';
import { SetActiveDto } from '../common/dto/set-active.dto';
import { ParseIdPipe } from '../common/pipes/parse-id.pipe';
import { Roles } from '../auth/decorators/roles.decorator';

@SkipThrottle()
@Controller('step-templates')
export class StepTemplatesController {
  constructor(private readonly stepTemplatesService: StepTemplatesService) {}

  @Roles('manager', 'analyst', 'director', 'admin')
  @Post()
  create(@Body() createStepTemplateDto: CreateStepTemplateDto) {
    return this.stepTemplatesService.create(createStepTemplateDto);
  }

  @Get()
  findAll(@Query() query: IncludeInactiveQueryDto) {
    return this.stepTemplatesService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseIdPipe) id: number) {
    return this.stepTemplatesService.findOne(id);
  }

  @Get(':id/impact')
  impact(@Param('id', ParseIdPipe) id: number) {
    return this.stepTemplatesService.impact(id);
  }

  @Roles('manager', 'analyst', 'director', 'admin')
  @Patch(':id')
  update(
    @Param('id', ParseIdPipe) id: number,
    @Body() updateStepTemplateDto: UpdateStepTemplateDto,
  ) {
    return this.stepTemplatesService.update(id, updateStepTemplateDto);
  }

  @Roles('manager', 'analyst', 'director', 'admin')
  @Patch(':id/active')
  setActive(
    @Param('id', ParseIdPipe) id: number,
    @Body() { active }: SetActiveDto,
  ) {
    return this.stepTemplatesService.setActive(id, active);
  }

  @Roles('manager', 'director', 'admin')
  @Delete(':id')
  remove(@Param('id', ParseIdPipe) id: number) {
    return this.stepTemplatesService.remove(id);
  }
}
