import {
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsString,
  MinLength,
  ValidateIf,
} from 'class-validator';

export const USER_ROLES = [
  'operator',
  'manager',
  'analyst',
  'director',
  'admin',
] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** Cargos que enxergam e administram todas as filiais; por isso não precisam de filial própria. */
export const ALL_BRANCHES_ROLES: readonly UserRole[] = ['director', 'admin'];

export class CreateUserDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsIn(USER_ROLES)
  role: UserRole;

  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsString()
  @MinLength(6)
  password: string;

  @ValidateIf((dto: CreateUserDto) => !ALL_BRANCHES_ROLES.includes(dto.role))
  @IsInt()
  @IsNotEmpty()
  branch_id?: number;
}
