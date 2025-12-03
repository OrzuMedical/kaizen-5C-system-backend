import {
  Controller,
  Post,
  Body,
  UsePipes,
  ValidationPipe,
  Get,
  Req,
  Delete,
  Param,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { Permissions } from '@/common/decorators/permissions.decorator';
import { PermissionNames } from '@/common/constants/permissions.constants';
import { Public } from '@/common/decorators/public.decorator';

@Controller('users')
@UsePipes(new ValidationPipe({ transform: true }))
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post('register')
  @Public() // ⚠️ Если создание пользователей только для админов, используйте @Permissions(PermissionNames.USER_CREATE)
  async register(@Body() createUserDto: CreateUserDto) {
    const user = await this.usersService.create(createUserDto);
    const { password, ...result } = user;
    return result;
  }

  @Get()
  @Permissions(PermissionNames.USER_READ) // ⭐️ Обновлено: Право на просмотр списка пользователей
  findAll(@Req() req: any) {
    return this.usersService.findAll(req.user);
  }

  @Delete('/:id')
  @Permissions(PermissionNames.USER_DELETE) // ⭐️ Обновлено: Право на удаление пользователя
  delete(@Req() req: any, @Param('id') id: number) {
    return this.usersService.delete(req.user, id);
  }
}
