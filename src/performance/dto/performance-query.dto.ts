import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Min, ValidateBy } from 'class-validator';
import type { VariationFilter } from '../performance.constants';

const IsVariationFilter = () =>
  ValidateBy({
    name: 'isVariationFilter',
    validator: {
      validate: (value) =>
        value === 'all' ||
        value === 'none' ||
        (Number.isInteger(value) && (value as number) > 0),
      defaultMessage: () => 'Variação inválida (use all, none ou o id).',
    },
  });

const PERIOD_MESSAGE = 'Informe a data inicial e a data final.';

export class PerformanceQueryDto {
  @Type(() => Number)
  @IsInt({ message: 'Operador inválido.' })
  @Min(1, { message: 'Operador inválido.' })
  operator_id: number;

  @Type(() => Number)
  @IsInt({ message: 'Produto inválido.' })
  @Min(1, { message: 'Produto inválido.' })
  product_id: number;

  @Type(() => Number)
  @IsInt({ message: 'Etapa inválida.' })
  @Min(1, { message: 'Etapa inválida.' })
  step_template_id: number;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  )
  @IsVariationFilter()
  variation: VariationFilter;

  /** O período é validado no serviço (validatePeriod), com as mensagens da especificação. */
  @IsString({ message: PERIOD_MESSAGE })
  @IsOptional()
  start?: string;

  @IsString({ message: PERIOD_MESSAGE })
  @IsOptional()
  end?: string;
}
