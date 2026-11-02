import { ValidateBy } from 'class-validator';
import { isIsoDate } from '../utils/date.util';

export const IsIsoDate = () =>
  ValidateBy({
    name: 'isIsoDate',
    validator: {
      validate: (value) => isIsoDate(value),
      defaultMessage: () => 'Data inválida (use AAAA-MM-DD).',
    },
  });
