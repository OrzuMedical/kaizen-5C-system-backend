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
  @Public()
  async register(@Body() createUserDto: CreateUserDto) {
    const user = await this.usersService.create(createUserDto);
    const { password, ...result } = user;
    return result;
  }

  @Get()
  @Permissions(PermissionNames.USER_READ_ALL)
  findAll(@Req() req: any) {
    return this.usersService.findAll(req.user);
  }

  @Delete('/:id')
  @Permissions(PermissionNames.ROLE_MANAGE)
  delete(@Req() req: any, @Param('id') id: number) {
    return this.usersService.delete(req.user, id);
  }
}
