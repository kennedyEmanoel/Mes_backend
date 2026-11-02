import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreateOperatorDto } from './create-operator.dto';

export class UpdateOperatorDto extends PartialType(
  OmitType(CreateOperatorDto, ['branch_id'] as const),
) {}
