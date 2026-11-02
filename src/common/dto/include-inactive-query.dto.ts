import { IsBoolean, IsOptional } from 'class-validator';
import { BooleanQuery } from './text-transforms';

export class IncludeInactiveQueryDto {
  @BooleanQuery()
  @IsBoolean({ message: 'include_inactive deve ser true ou false.' })
  @IsOptional()
  include_inactive?: boolean;
}
