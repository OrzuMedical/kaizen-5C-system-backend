// branches/dto/update-branch.dto.ts

import { PartialType } from '@nestjs/mapped-types';
import { CreateBranchDto } from './create-branch.dto';
import { IsNumber, IsOptional } from 'class-validator';

export class UpdateBranchDto extends PartialType(CreateBranchDto) {
    @IsNumber()
    @IsOptional()
    id?: number;
}