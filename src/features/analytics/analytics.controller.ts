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
  @Permissions(PermissionNames.ROLE_MANAGE)
  getBranchReport(@Req() req: any, @Query() query: ReportQueryFilters) {
    return this.analyticsService.getBranchReport(req.user, query);
  }

  @Get('user/solutions/:userId')
  @Permissions(PermissionNames.USER_READ_ALL)
  async getAllUserSolutions(@Param('userId') userId: string, @Req() req: any) {
    return this.analyticsService.getAllSolutionsByUserId(+userId, req.user);
  }

  @Get('department')
  @Permissions(PermissionNames.ROLE_MANAGE)
  getDepartmentStats(@Req() req: any, @Query() query: ReportQueryFilters) {
    return this.analyticsService.getDepartmentStats(req.user, query);
  }

  @Get('user/:solutionId')
  @Permissions(PermissionNames.TASK_READ_OWN)
  getUserTestStats(@Param('solutionId') solutionId: string, @Req() req: any) {
    return this.analyticsService.getUserTestStats(+solutionId, req.user);
  }
}
