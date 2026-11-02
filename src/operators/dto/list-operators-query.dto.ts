import { Type } from 'class-transformer';
import { IsInt, IsOptional } from 'class-validator';
import { IncludeInactiveQueryDto } from '../../common/dto/include-inactive-query.dto';

export class ListOperatorsQueryDto extends IncludeInactiveQueryDto {
  @Type(() => Number)
  @IsInt({ message: 'Filial inválida.' })
  @IsOptional()
  branch_id?: number;
}
