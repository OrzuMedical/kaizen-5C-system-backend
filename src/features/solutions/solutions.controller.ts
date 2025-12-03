// src/features/solutions/solutions.controller.ts

import {
  Controller,
  Post,
  Body,
  Get,
  Req,
  UsePipes,
  ValidationPipe,
  Param,
} from '@nestjs/common';
import { SubmitSolutionDto } from './dto/submit-solution.dto'; // Создайте этот DTO
import { Permissions } from '@/common/decorators/permissions.decorator';
import { PermissionNames } from '@/common/constants/permissions.constants';
import { SolutionsService } from './solutions.service';

@Controller('solutions')
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class SolutionsController {
  constructor(private readonly solutionsService: SolutionsService) {}

  @Post('start/:testId')
  @Permissions(PermissionNames.TEST_READ_ATTEMPT)
  async startAttempt(@Param('testId') testId: string, @Req() req: any) {
    return this.solutionsService.startAttempt({
      testId: +testId,
      userId: req.user.id,
      branchId: req.user.branchId,
      departmentName: req.user.departmentName,
    });
  }

  @Post('submit/:solutionId')
  @Permissions(PermissionNames.TEST_READ_ATTEMPT)
  async submitSolution(
    @Param('solutionId') solutionId: number,
    @Req() req,
    @Body() body: SubmitSolutionDto,
  ) {
    return this.solutionsService.submitAnswers({
      solutionId,
      userId: req.user.id,
      departmentName: body.departmentName,
      answers: body.answers,
    });
  }

  @Get('my/:solutionId')
  @Permissions(PermissionNames.TEST_READ_ATTEMPT)
  async getMyResult(@Param('solutionId') solutionId: string, @Req() req: any) {
    return this.solutionsService.getSolutionById(+solutionId, req.user);
  }

  @Get('branch/report')
  @Permissions(PermissionNames.TEST_READ_ATTEMPT)
  async getBranchReport(@Req() req: any) {
    return this.solutionsService.getBranchReport(req.user);
  }
}
