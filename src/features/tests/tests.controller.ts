import {
  Controller,
  Post,
  Body,
  Get,
  Req,
  UsePipes,
  ValidationPipe,
  Param,
  Put,
  Delete,
  HttpCode,
  HttpStatus,
  Query,
  Global,
} from '@nestjs/common';
import { TestsService } from './tests.service';
import { CreateTestDto } from './dto/create-test.dto';
import { UpdateTestDto } from './dto/update-test.dto';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { PermissionNames } from '@/common/constants/permissions.constants';
import { Public } from '@/common/decorators/public.decorator';

@Controller('tests')
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class TestsController {
  constructor(private readonly testsService: TestsService) {}

  @Post()
  @Permissions(PermissionNames.ROLE_MANAGE)
  async create(
    @Body() createTestDto: CreateTestDto,
    @Req() req: any,
    @Query('global') isGlobal: string,
  ) {
    const isGlobalTest = isGlobal === 'true';
    return this.testsService.create(createTestDto, req.user, isGlobalTest);
  }

  @Get()
  @Permissions(PermissionNames.USER_READ_ALL)
  findAll(@Req() req: any) {
    return this.testsService.findAll(req.user);
  }

  @Get(':id')
  @Public()
  findAllPublic(@Param('id') id: string, @Req() req: any) {
    return this.testsService.find(Number(id));
  }

  @Get(':id')
  @Permissions(PermissionNames.USER_READ_ALL)
  findOne(@Param('id') id: string, @Req() req: any) {
    return this.testsService.findOneWithRelations(+id, req.user);
  }

  @Put(':id')
  @Permissions(PermissionNames.ROLE_MANAGE)
  async update(
    @Param('id') id: string,
    @Body() updateTestDto: UpdateTestDto,
    @Req() req: any,
  ) {
    return this.testsService.update(+id, updateTestDto, req.user);
  }

  @Delete(':id')
  @Permissions(PermissionNames.ROLE_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id') id: string, @Req() req: any) {
    await this.testsService.remove(+id, req.user);
  }
}
