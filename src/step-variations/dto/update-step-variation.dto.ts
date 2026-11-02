import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreateStepVariationDto } from './create-step-variation.dto';

export class UpdateStepVariationDto extends PartialType(
  OmitType(CreateStepVariationDto, ['step_template_id'] as const),
) {}
