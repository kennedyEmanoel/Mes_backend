import { IntersectionType, PartialType } from '@nestjs/mapped-types';
import { FindCardQueryDto } from './find-card-query.dto';
import { UpdateDefaultTargetDto } from './update-default-target.dto';

export class OpenCardDto extends IntersectionType(
  FindCardQueryDto,
  PartialType(UpdateDefaultTargetDto),
) {}
