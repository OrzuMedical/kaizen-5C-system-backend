import { Controller, Get, Post, Body, Param, Delete, HttpCode, HttpStatus, UsePipes, ValidationPipe } from '@nestjs/common';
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
  @Permissions(PermissionNames.ROLE_MANAGE)
  create(@Body() createRoleDto: CreateRoleDto) {
    return this.rolesService.create(createRoleDto);
  }

  @Post(':id/permissions')
  @Permissions(PermissionNames.ROLE_MANAGE)
  async assignPermissions(
    @Param('id') id: string,
    @Body() assignPermissionsDto: AssignPermissionsDto,
  ) {
    return this.rolesService.addPermissionsToRole(
      +id, 
      assignPermissionsDto.permissionNames
    );
  }

  @Get()
  @Permissions(PermissionNames.USER_READ_ALL)
  findAll() {
    return this.rolesService.findAll();
  }

  @Get(':id')
  @Permissions(PermissionNames.ROLE_MANAGE)
  @Permissions(PermissionNames.USER_READ_ALL)
  findOne(@Param('id') id: string) {
    return this.rolesService.findOne(+id); 
  }

  @Delete(':id')
  @Permissions(PermissionNames.ROLE_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT) 
  remove(@Param('id') id: string) {
    return this.rolesService.remove(+id);
  }
}