import { IsInt, Min } from 'class-validator';

export class AddOperatorDto {
  @IsInt({ message: 'Operador inválido.' })
  @Min(1, { message: 'Operador inválido.' })
  operator_id: number;
}
