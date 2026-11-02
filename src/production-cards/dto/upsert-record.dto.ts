import { IsInt, IsNotEmpty, IsString, MaxLength, Min } from 'class-validator';
import { CleanText } from '../../common/dto/text-transforms';

export class UpsertRecordDto {
  @CleanText()
  @IsString({ message: 'Horário é obrigatório.' })
  @IsNotEmpty({ message: 'Horário é obrigatório.' })
  @MaxLength(20, { message: 'Horário deve ter no máximo 20 caracteres.' })
  time_slot: string;

  @IsInt({ message: 'Meta deve ser um número inteiro.' })
  @Min(1, { message: 'Meta deve ser maior que zero para salvar o registro.' })
  target: number;

  @IsInt({
    message: 'Realizado deve ser um número inteiro maior ou igual a zero.',
  })
  @Min(0, {
    message: 'Realizado deve ser um número inteiro maior ou igual a zero.',
  })
  produced: number;
}
