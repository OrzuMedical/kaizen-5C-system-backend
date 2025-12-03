import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class GetAccessTokenByPasswordDto {
  @IsString({ message: 'Пароль должен быть строкой' })
  @MinLength(6, { message: 'Пароль должен содержать минимум 6 символов' })
  @IsNotEmpty({ message: 'Пароль не может быть пустым' })
  password: string;

  @IsString({ message: 'Отделение должен быть строкой' })
  @IsNotEmpty({ message: 'Отделение не может быть пустым' })
  departmentName: string;
}
