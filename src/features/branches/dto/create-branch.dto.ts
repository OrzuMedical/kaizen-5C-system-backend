import { IsNotEmpty, IsString, IsOptional, MaxLength } from 'class-validator';

export class CreateBranchDto {
  @IsString()
  @IsNotEmpty({ message: 'Название филиала не может быть пустым.' })
  @MaxLength(100, { message: 'Название филиала не должно превышать 100 символов.' })
  name: string;

  @IsString()
  @IsOptional()
  @MaxLength(255, { message: 'Адрес не должен превышать 255 символов.' })
  address?: string;
}