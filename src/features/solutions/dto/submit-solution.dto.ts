import { Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

export class AnswerSubmissionDto {
  @IsString({ message: 'Идентификатор вопроса должен быть строкой.' })
  @IsNotEmpty()
  questionId: string;

  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @IsOptional()
  selectedAnswerIds?: string[] | null;

  @IsString({ message: 'Текстовый ответ должен быть строкой.' })
  @IsOptional()
  userAnswerText?: string | null;
}

export class SubmitSolutionDto {
  @IsString({ message: 'Название отделения должен быть строкой.' })
  @IsNotEmpty()
  departmentName: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AnswerSubmissionDto)
  answers: AnswerSubmissionDto[];
}