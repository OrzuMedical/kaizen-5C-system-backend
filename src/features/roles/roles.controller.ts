import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  HttpCode,
  HttpStatus,
  UsePipes,
  ValidationPipe,
  Req,
} from '@nestjs/common';
import { RolesService } from './roles.service';
import { CreateRoleDto } from './dto/create-role.dto';
import { AssignPermissionsDto } from '../permissions/dto/assign-permissions.dto';
import { PermissionNames } from '@/common/constants/permissions.constants';
import { Permissions } from '@/common/decorators/permissions.decorator';

@Controller('roles')
@UsePipes(new ValidationPipe())
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions(PermissionNames.ROLE_CREATE) // ⭐️ Обновлено: Право на создание роли
  create(@Body() createRoleDto: CreateRoleDto) {
    return this.rolesService.create(createRoleDto);
  }

  @Post(':id/permissions')
  @Permissions(PermissionNames.ROLE_UPDATE) // ⭐️ Обновлено: Право на обновление (изменение прав) роли
  async assignPermissions(
    @Param('id') id: string,
    @Body() assignPermissionsDto: AssignPermissionsDto,
  ) {
    return this.rolesService.addPermissionsToRole(
      +id,
      assignPermissionsDto.permissionNames,
    );
  }

  @Get()
  @Permissions(PermissionNames.ROLE_READ)
  async findAll(@Req() req) {
    return this.rolesService.findAll(req.user);
  }

  @Get(':id')
  @Permissions(PermissionNames.ROLE_READ) // ⭐️ Обновлено: Право на просмотр одной роли
  findOne(@Param('id') id: string) {
    return this.rolesService.findOne(+id);
  }

  @Delete(':id')
  @Permissions(PermissionNames.ROLE_DELETE) // ⭐️ Обновлено: Право на удаление роли
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string) {
    return this.rolesService.remove(+id);
  }
}
