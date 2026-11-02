import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { BranchQueryDto } from '../../common/dto/branch-query.dto';

const MESSAGE = 'Limite de dias inválido (1 a 90).';

export class DaysQueryDto extends BranchQueryDto {
  @Type(() => Number)
  @IsInt({ message: MESSAGE })
  @Min(1, { message: MESSAGE })
  @Max(90, { message: MESSAGE })
  @IsOptional()
  limit?: number;
}
