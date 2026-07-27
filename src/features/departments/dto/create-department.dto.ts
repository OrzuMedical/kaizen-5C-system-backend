import { IsInt, IsNotEmpty, IsString, MaxLength, Min } from 'class-validator';

export class CreateDepartmentDto {
  @IsString()
  @IsNotEmpty({ message: 'Название отделения не может быть пустым.' })
  @MaxLength(150, {
    message: 'Название отделения не должно превышать 150 символов.',
  })
  name: string;

  @IsInt()
  @Min(1)
  branchId: number;
}
