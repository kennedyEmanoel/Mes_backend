import { IsInt, Min } from 'class-validator';

const MESSAGE =
  'Meta por hora deve ser um número inteiro maior ou igual a zero.';

export class UpdateDefaultTargetDto {
  @IsInt({ message: MESSAGE })
  @Min(0, { message: MESSAGE })
  default_hourly_target: number;
}
