import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { CleanText } from '../../common/dto/text-transforms';

export class CreateOperatorDto {
  @CleanText()
  @IsString({ message: 'Nome é obrigatório.' })
  @IsNotEmpty({ message: 'Nome é obrigatório.' })
  @MaxLength(60, { message: 'Nome deve ter no máximo 60 caracteres.' })
  name: string;

  @IsInt({ message: 'Filial inválida.' })
  @IsOptional()
  branch_id?: number;
}
