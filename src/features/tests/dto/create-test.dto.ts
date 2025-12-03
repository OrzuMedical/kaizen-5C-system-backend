import { IsNotEmpty, IsString, ValidateNested, IsArray } from 'class-validator';
import { Type } from 'class-transformer';
import { TestGroupDto } from './test-group.dto';

export class CreateTestDto {
  @IsString()
  @IsNotEmpty()
  title: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TestGroupDto)
  groups: TestGroupDto[];
}