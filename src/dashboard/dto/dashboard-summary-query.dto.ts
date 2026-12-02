import { BranchQueryDto } from '../../common/dto/branch-query.dto';
import { IsIsoDate } from '../../common/dto/is-iso-date.decorator';

export class DashboardSummaryQueryDto extends BranchQueryDto {
  /** "Hoje" no calendário de quem consulta (o navegador manda; o servidor pode estar em UTC). */
  @IsIsoDate()
  date: string;
}
