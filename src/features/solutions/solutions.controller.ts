import {
  Controller,
  Post,
  Body,
  Get,
  Req,
  UsePipes,
  ValidationPipe,
  Param,
  Delete,
} from '@nestjs/common';
import { SubmitSolutionDto } from './dto/submit-solution.dto';
import { Permissions } from '@/common/decorators/permissions.decorator';
import { PermissionNames } from '@/common/constants/permissions.constants';
import { SolutionsService } from './solutions.service';

@Controller('solutions')
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class SolutionsController {
  constructor(private readonly solutionsService: SolutionsService) {}

  @Post('start/:testId')
  @Permissions(PermissionNames.TEST_ATTEMPT_START) // ⭐️ Обновлено: Право на начало попытки
  async startAttempt(@Param('testId') testId: string, @Req() req: any) {
    return this.solutionsService.startAttempt({
      testId: +testId,
      userId: req.user.id,
      branchId: req.user.branchId,
      departmentName: req.user.departmentName,
    });
  }

  @Post('submit/:solutionId')
  @Permissions(PermissionNames.TEST_ATTEMPT_SUBMIT) // ⭐️ Обновлено: Право на отправку ответов
  async submitSolution(
    @Param('solutionId') solutionId: number,
    @Req() req,
    @Body() body: SubmitSolutionDto,
  ) {
    return this.solutionsService.submitAnswers({
      solutionId,
      userId: req.user.id,
      departmentName: req.user.departmentName,
      answers: body.answers,
    });
  }

  @Post('ai-chat/:solutionId')
  @Permissions(PermissionNames.TEST_ATTEMPT_READ_OWN)
  async chatAi(
    @Param('solutionId') solutionId: string,
    @Body('messages') messages: any[],
    @Req() req: any,
  ) {
    return this.solutionsService.chatWithAi(+solutionId, req.user, messages);
  }

  @Get('my/:solutionId')
  @Permissions(PermissionNames.TEST_ATTEMPT_READ_OWN)
  async getMyResult(@Param('solutionId') solutionId: string, @Req() req: any) {
    return this.solutionsService.getSolutionById(+solutionId, req.user);
  }

  @Post('ai-generate/:solutionId') // 👈 НОВЫЙ РОУТ
  @Permissions(PermissionNames.TEST_ATTEMPT_READ_OWN)
  async generateAiReport(
    @Param('solutionId') solutionId: string,
    @Req() req: any,
  ) {
    // Генерирует рекомендацию только по явному запросу
    return this.solutionsService.getAiRecommendation(+solutionId, req.user);
  }

  @Get('branch/report')
  @Permissions(PermissionNames.ANALYTICS_READ_BRANCH) // ⭐️ Обновлено: Право на просмотр отчета по филиалу
  async getBranchReport(@Req() req: any) {
    return this.solutionsService.getBranchReport(req.user);
  }

  @Delete(':id')
  @Permissions(PermissionNames.TEST_ATTEMPT_DELETE) // ⚠️ Убедитесь, что это разрешение добавлено в константы
  async deleteSolution(@Param('id') id: string) {
    return this.solutionsService.deleteSolution(+id);
  }
}
