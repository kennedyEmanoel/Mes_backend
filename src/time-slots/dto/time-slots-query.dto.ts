import { IsOptional } from 'class-validator';
import { IsIsoDate } from '../../common/dto/is-iso-date.decorator';

export class TimeSlotsQueryDto {
  @IsIsoDate()
  @IsOptional()
  date?: string;
}
