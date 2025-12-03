// branches/branches.controller.ts

import {
  Controller,
  Post,
  Body,
  Get,
  Param,
  Put,
  Delete,
  UsePipes,
  ValidationPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { BranchesService } from './branches.service';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { PermissionNames } from '@/common/constants/permissions.constants';

@Controller('branches')
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class BranchesController {
  constructor(private readonly branchesService: BranchesService) {}

  @Post()
  @Permissions(PermissionNames.ROLE_MANAGE)
  async create(@Body() createBranchDto: CreateBranchDto) {
    return this.branchesService.create(createBranchDto);
  }

  @Get()
  @Permissions(PermissionNames.USER_READ_ALL)
  findAll() {
    return this.branchesService.findAll();
  }

  @Get(':id')
  @Permissions(PermissionNames.USER_READ_ALL)
  findOne(@Param('id') id: string) {
    return this.branchesService.findOne(+id);
  }

  @Put(':id')
  @Permissions(PermissionNames.ROLE_MANAGE)
  async update(
    @Param('id') id: string,
    @Body() updateBranchDto: UpdateBranchDto,
  ) {
    return this.branchesService.update(+id, updateBranchDto);
  }

  @Delete(':id')
  @Permissions(PermissionNames.ROLE_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id') id: string) {
    await this.branchesService.remove(+id);
  }
}
