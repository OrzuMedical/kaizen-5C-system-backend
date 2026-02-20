import {
  Controller,
  Post,
  Body,
  UsePipes,
  ValidationPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { Public } from '@/common/decorators/public.decorator';
import { LoginUserDto } from './dto/login-user.dto';
import { GetAccessTokenByPasswordDto } from './dto/auth-access.dto';

@Controller('auth')
@UsePipes(new ValidationPipe({ transform: true }))
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK) // Явно указываем 200, так как мы не создаем ресурс, а получаем токен
  async login(@Body() loginUserDto: LoginUserDto) {
    return this.authService.login(loginUserDto);
  }

  @Public()
  @Post('get-access-token-by-password')
  @HttpCode(HttpStatus.OK)
  async getAccessTokenByPassword(@Body() body: GetAccessTokenByPasswordDto) {
    return this.authService.getAccessTokenByPassword(
      body.password,
      body.departmentName,
    );
  }

  @Public()
  @Post('check-password')
  @HttpCode(HttpStatus.OK)
  async checkPassword(@Body('password') password: string) {
    return this.authService.checkPasswordForBranch(password);
  }
}