import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { Request } from 'express';
import { Permissions } from '@/common/decorators/permissions.decorator';
import { PermissionNames } from '@/common/constants/permissions.constants';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { CurrentUser, DepartmentsService } from './departments.service';

interface AuthenticatedRequest extends Request {
  user: CurrentUser;
}

@Controller('departments')
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class DepartmentsController {
  constructor(private readonly departmentsService: DepartmentsService) {}

  @Post()
  @Permissions(PermissionNames.DEPARTMENT_CREATE)
  create(@Body() dto: CreateDepartmentDto, @Req() req: AuthenticatedRequest) {
    return this.departmentsService.create(dto, req.user);
  }

  @Get()
  @Permissions(PermissionNames.DEPARTMENT_READ)
  findAll(
    @Req() req: AuthenticatedRequest,
    @Query('branchId') branchId?: string,
  ) {
    return this.departmentsService.findAll(
      req.user,
      branchId ? Number(branchId) : undefined,
    );
  }

  @Get('available')
  @Permissions(PermissionNames.DEPARTMENT_READ)
  findAvailable(@Req() req: AuthenticatedRequest) {
    return this.departmentsService.findAvailableForTests(req.user);
  }
}
