import { Controller, Get, Req, Query, Param } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { Permissions } from '@/common/decorators/permissions.decorator';
import { PermissionNames } from '@/common/constants/permissions.constants';

// Интерфейс фильтров, приходящих с фронтенда
export interface ReportQueryFilters {
  startDate?: string;
  endDate?: string;
  branchId?: number;
}

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  // ==========================================================
  // 1. СПИСОК РЕШЕНИЙ ПОЛЬЗОВАТЕЛЯ (История тестов)
  // ==========================================================
  @Get('user/solutions/:userId')
  @Permissions(PermissionNames.ANALYTICS_READ_USER)
  async getAllUserSolutions(@Param('userId') userId: string, @Req() req: any) {
    return this.analyticsService.getAllSolutionsByUserId(+userId, req.user);
  }

  // ==========================================================
  // 2. ОТЧЕТ ПО ФИЛИАЛАМ (BranchReportWidget)
  // ==========================================================
  @Get('branch')
  @Permissions(PermissionNames.ANALYTICS_READ_BRANCH)
  async getBranchReport(
    @Req() req: any,
    @Query() query: ReportQueryFilters,
  ) {
    // Если у пользователя есть свой branchId (он не супер-админ),
    // принудительно фильтруем по его филиалу.
    const effectiveQuery = {
      ...query,
      branchId: req.user.branchId || query.branchId,
    };

    return this.analyticsService.getBranchReport(effectiveQuery);
  }

  // ==========================================================
  // 3. ОТЧЕТ ПО ОТДЕЛЕНИЯМ (DepartmentReportWidget)
  // ==========================================================
  @Get('department')
  @Permissions(PermissionNames.ANALYTICS_READ_DEPARTMENT)
  async getDepartmentReport(
    @Req() req: any,
    @Query() query: ReportQueryFilters,
  ) {
    // Аналогично, учитываем branchId пользователя
    const effectiveQuery = {
      ...query,
      branchId: req.user.branchId || query.branchId,
    };

    // ВАЖНО: Вызываем новый метод getFullDepartmentReport, 
    // который возвращает структуру { departmentStats, frequentErrors, adminRecommendations }
    return this.analyticsService.getFullDepartmentReport(effectiveQuery);
  }

  // ==========================================================
  // 4. ДЕТАЛИ КОНКРЕТНОГО ТЕСТА (Просмотр ошибок)
  // ==========================================================
  @Get('user/:solutionId')
  @Permissions(PermissionNames.TEST_ATTEMPT_READ_OWN)
  async getUserTestStats(
    @Param('solutionId') solutionId: string,
    @Req() req: any,
  ) {
    return this.analyticsService.getUserTestStats(+solutionId, req.user);
  }
}