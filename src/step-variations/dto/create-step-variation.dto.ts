import { IsInt, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { CleanText } from '../../common/dto/text-transforms';

export class CreateStepVariationDto {
  @IsInt({ message: 'Etapa inválida.' })
  step_template_id: number;

  @CleanText()
  @IsString({ message: 'Nome é obrigatório.' })
  @IsNotEmpty({ message: 'Nome é obrigatório.' })
  @MaxLength(40, { message: 'Nome deve ter no máximo 40 caracteres.' })
  name: string;
}
