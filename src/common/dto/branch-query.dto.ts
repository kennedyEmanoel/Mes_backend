import { Type } from 'class-transformer';
import { IsInt, IsOptional } from 'class-validator';

export class BranchQueryDto {
  @Type(() => Number)
  @IsInt({ message: 'Filial inválida.' })
  @IsOptional()
  branch_id?: number;
}
