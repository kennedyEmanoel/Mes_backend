import { Type } from 'class-transformer';
import { IsInt, IsOptional } from 'class-validator';
import { IncludeInactiveQueryDto } from '../../common/dto/include-inactive-query.dto';

export class ListStepVariationsQueryDto extends IncludeInactiveQueryDto {
  @Type(() => Number)
  @IsInt({ message: 'Etapa inválida.' })
  @IsOptional()
  step_template_id?: number;
}
