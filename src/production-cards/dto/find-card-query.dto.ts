import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';
import { BranchQueryDto } from '../../common/dto/branch-query.dto';
import { IsIsoDate } from '../../common/dto/is-iso-date.decorator';

export class FindCardQueryDto extends BranchQueryDto {
  @IsIsoDate()
  date: string;

  @Type(() => Number)
  @IsInt({ message: 'Produto inválido.' })
  @Min(1, { message: 'Produto inválido.' })
  product_id: number;

  @Type(() => Number)
  @IsInt({ message: 'Etapa inválida.' })
  @Min(1, { message: 'Etapa inválida.' })
  step_template_id: number;

  @Type(() => Number)
  @IsInt({ message: 'Variação inválida.' })
  @Min(1, { message: 'Variação inválida.' })
  @IsOptional()
  variation_id?: number | null;
}
