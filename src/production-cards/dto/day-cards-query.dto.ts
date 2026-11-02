import { BranchQueryDto } from '../../common/dto/branch-query.dto';
import { IsIsoDate } from '../../common/dto/is-iso-date.decorator';

export class DayCardsQueryDto extends BranchQueryDto {
  @IsIsoDate()
  date: string;
}
