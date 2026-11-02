import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { BranchQueryDto } from '../../common/dto/branch-query.dto';
import { IsIsoDate } from '../../common/dto/is-iso-date.decorator';
import { OptionalText } from '../../common/dto/text-transforms';

export class DashboardQueryDto extends BranchQueryDto {
  @IsIsoDate()
  date: string;

  @Type(() => Number)
  @IsInt({ message: 'Produto inválido.' })
  @Min(1, { message: 'Produto inválido.' })
  @IsOptional()
  product_id?: number;

  @OptionalText()
  @IsString({ message: 'Faixa de horário inválida.' })
  @MaxLength(20, { message: 'Faixa de horário inválida.' })
  @IsOptional()
  time_slot?: string | null;
}
