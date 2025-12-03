import {
  Controller,
  Post,
  Body,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { LoginUserDto } from './dto/login-user.dto'; // Путь может отличаться
import { AuthService } from './auth.service';
import { Public } from '@/common/decorators/public.decorator';
import { GetAccessTokenByPasswordDto } from './dto/auth-access.dto';

@Controller('auth')
@UsePipes(new ValidationPipe({ transform: true }))
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  async login(@Body() loginUserDto: LoginUserDto) {
    return this.authService.login(loginUserDto);
  }

  @Public()
  @Post('get-access-token-by-password')
  async refresh(@Body() body: GetAccessTokenByPasswordDto) {
    return this.authService.getAccessTokenByPassword(
      body.password,
      body.departmentName,
    );
  }
}
