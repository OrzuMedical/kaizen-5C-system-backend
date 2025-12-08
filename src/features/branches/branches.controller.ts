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
  Req, // 1. Импортируем Req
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
  @Permissions(PermissionNames.BRANCH_CREATE)
  async create(@Body() createBranchDto: CreateBranchDto) {
    return this.branchesService.create(createBranchDto);
  }

  @Get()
  @Permissions(PermissionNames.BRANCH_READ)
  // 2. Добавляем @Req() req
  findAll(@Req() req) {
    // 3. Передаем пользователя в сервис
    return this.branchesService.findAll(req.user);
  }

  @Get(':id')
  @Permissions(PermissionNames.BRANCH_READ)
  findOne(@Param('id') id: string) {
    return this.branchesService.findOne(+id);
  }

  @Put(':id')
  @Permissions(PermissionNames.BRANCH_UPDATE)
  async update(
    @Param('id') id: string,
    @Body() updateBranchDto: UpdateBranchDto,
  ) {
    return this.branchesService.update(+id, updateBranchDto);
  }

  @Delete(':id')
  @Permissions(PermissionNames.BRANCH_DELETE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id') id: string) {
    await this.branchesService.remove(+id);
  }
}