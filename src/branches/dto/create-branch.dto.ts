import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { CleanText } from '../../common/dto/text-transforms';

export class CreateBranchDto {
  @CleanText()
  @IsString({ message: 'Nome é obrigatório.' })
  @IsNotEmpty({ message: 'Nome é obrigatório.' })
  @MaxLength(60, { message: 'Nome deve ter no máximo 60 caracteres.' })
  name: string;
}
