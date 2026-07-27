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
} from '@nestjs/common';
import { TestsService } from './tests.service';
import { CreateTestDto } from './dto/create-test.dto';
import { UpdateTestDto } from './dto/update-test.dto';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { PermissionNames } from '@/common/constants/permissions.constants';

@Controller('tests')
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class TestsController {
  constructor(private readonly testsService: TestsService) {}

  @Post()
  @Permissions(PermissionNames.TEST_CREATE) // ⭐️ Обновлено: Право на создание теста
  async create(
    @Body() createTestDto: CreateTestDto,
    @Req() req: any,
    @Query('global') isGlobal: string,
  ) {
    const isGlobalTest = isGlobal === 'true';
    return this.testsService.create(createTestDto, req.user, isGlobalTest);
  }

  @Get()
  @Permissions(PermissionNames.TEST_READ) // ⭐️ Обновлено: Право на просмотр списка тестов
  findAll(@Req() req: any) {
    return this.testsService.findAll(req.user);
  }

  @Get(':id')
  @Permissions(PermissionNames.TEST_READ)
  findOne(@Param('id') id: string, @Req() req: any) {
    return this.testsService.findOneWithRelations(+id, req.user);
  }

  @Get(':id/attempt')
  @Permissions(PermissionNames.TEST_ATTEMPT_START)
  findOneForAttempt(@Param('id') id: string, @Req() req: any) {
    return this.testsService.findOneForAttempt(+id, req.user);
  }

  @Put(':id')
  @Permissions(PermissionNames.TEST_UPDATE) // ⭐️ Обновлено: Право на редактирование
  async update(
    @Param('id') id: string,
    @Body() updateTestDto: UpdateTestDto,
    @Req() req: any,
  ) {
    return this.testsService.update(+id, updateTestDto, req.user);
  }

  // @Delete(':id')
  // @Permissions(PermissionNames.TEST_DELETE) // ⭐️ Обновлено: Право на удаление
  // @HttpCode(HttpStatus.NO_CONTENT)
  // async remove(@Param('id') id: string, @Req() req: any) {
  //   await this.testsService.remove(+id, req.user);
  // }
}
