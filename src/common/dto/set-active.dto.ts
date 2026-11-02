import { IsBoolean } from 'class-validator';

export class SetActiveDto {
  @IsBoolean({ message: 'Informe se o cadastro está ativo (true ou false).' })
  active: boolean;
}
