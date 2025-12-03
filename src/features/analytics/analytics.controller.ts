import { Controller, Get, Req, Query, Param } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { Permissions } from '@/common/decorators/permissions.decorator';
import { PermissionNames } from '@/common/constants/permissions.constants';

interface ReportQueryFilters {
  startDate?: string;
  endDate?: string;
}

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('branch')
  @Permissions(PermissionNames.ANALYTICS_READ_BRANCH) // ⭐️ Обновлено: Специфичное право для отчета по филиалу
  getBranchReport(@Req() req: any, @Query() query: ReportQueryFilters) {
    return this.analyticsService.getBranchReport(req.user, query);
  }

  @Get('user/solutions/:userId')
  @Permissions(PermissionNames.ANALYTICS_READ_USER) // ⭐️ Обновлено: Право на просмотр аналитики пользователя
  async getAllUserSolutions(@Param('userId') userId: string, @Req() req: any) {
    return this.analyticsService.getAllSolutionsByUserId(+userId, req.user);
  }

  @Get('department')
  @Permissions(PermissionNames.ANALYTICS_READ_DEPARTMENT) // ⭐️ Обновлено: Право для отчета по отделам
  getDepartmentStats(@Req() req: any, @Query() query: ReportQueryFilters) {
    return this.analyticsService.getDepartmentStats(req.user, query);
  }

  @Get('user/:solutionId')
  @Permissions(PermissionNames.TEST_ATTEMPT_READ_OWN) // ⭐️ Обновлено: Право на просмотр результата теста
  getUserTestStats(@Param('solutionId') solutionId: string, @Req() req: any) {
    return this.analyticsService.getUserTestStats(+solutionId, req.user);
  }
}