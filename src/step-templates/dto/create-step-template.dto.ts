import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { CleanText, OptionalText } from '../../common/dto/text-transforms';

export class CreateStepTemplateDto {
  @CleanText()
  @IsString({ message: 'Nome é obrigatório.' })
  @IsNotEmpty({ message: 'Nome é obrigatório.' })
  @MaxLength(40, { message: 'Nome deve ter no máximo 40 caracteres.' })
  name: string;

  @OptionalText()
  @IsString({ message: 'Descrição inválida.' })
  @MaxLength(300, { message: 'Descrição deve ter no máximo 300 caracteres.' })
  @IsOptional()
  description?: string | null;
}
