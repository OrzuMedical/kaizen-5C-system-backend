import { IsNotEmpty, IsString, IsBoolean, IsOptional } from 'class-validator';

export class AnswerDto {
  @IsString()
  @IsOptional()
  id?: string;

  @IsString()
  @IsNotEmpty()
  text: string;

  @IsBoolean()
  isCorrect: boolean;
}