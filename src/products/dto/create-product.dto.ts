import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { CleanText, OptionalText } from '../../common/dto/text-transforms';

export class CreateProductDto {
  @CleanText()
  @IsString({ message: 'SKU é obrigatório.' })
  @IsNotEmpty({ message: 'SKU é obrigatório.' })
  sku: string;

  @CleanText()
  @IsString({ message: 'Nome é obrigatório.' })
  @IsNotEmpty({ message: 'Nome é obrigatório.' })
  @MaxLength(80, { message: 'Nome deve ter no máximo 80 caracteres.' })
  commercial_name: string;

  @OptionalText()
  @IsString({ message: 'Versão inválida.' })
  @MaxLength(20, { message: 'Versão deve ter no máximo 20 caracteres.' })
  @IsOptional()
  version?: string | null;

  @OptionalText()
  @IsString({ message: 'Descrição inválida.' })
  @MaxLength(300, { message: 'Descrição deve ter no máximo 300 caracteres.' })
  @IsOptional()
  description?: string | null;
}
