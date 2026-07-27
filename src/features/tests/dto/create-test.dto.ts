import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { TestGroupDto } from './test-group.dto';

export class CreateTestDto {
  @IsString()
  @IsNotEmpty()
  title: string;

  @IsArray()
  @ArrayNotEmpty({ message: 'Выберите хотя бы одно отделение.' })
  @ArrayUnique({ message: 'Отделения не должны повторяться.' })
  @IsString({ each: true })
  departmentNames: string[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TestGroupDto)
  groups: TestGroupDto[];
}
