import { IsString, IsNotEmpty, IsOptional, Length } from 'class-validator';

export class CreateRoleDto {
  @IsString({ message: 'Название должно быть строкой' })
  @IsNotEmpty({ message: 'Название роли не может быть пустым' })
  @Length(3, 30, { message: 'Длина названия должна быть от 3 до 30 символов' })
  name: string;

  @IsString({ message: 'Описание должно быть строкой' })
  @IsOptional() 
  description?: string;
}