import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';
import { LoginUserDto } from './dto/login-user.dto';
import { JwtPayload } from 'jsonwebtoken';
import { DepartmentsService } from '../departments/departments.service';

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private departmentsService: DepartmentsService,
  ) {}

  async validateUser(login: string, pass: string): Promise<any> {
    const user = await this.usersService.findByLogin(login);

    if (!user) {
      return null;
    }

    if (user.password !== pass) {
      return null;
    }

    return user;
  }

  async login(loginUserDto: LoginUserDto): Promise<{ accessToken: string }> {
    const user = await this.validateUser(
      loginUserDto.login,
      loginUserDto.password,
    );

    if (!user) {
      throw new UnauthorizedException('Неправильный логин или пароль');
    }

    const permissions = await this.usersService.getPermissionsForUser(user.id);

    const branchId = user.branchId || null;
    const branchName = user.branch ? user.branch.name : null;

    const payload = {
      login: user.login,
      sub: user.id,
      roleName: user.role ? user.role.name : null, // Также полезно обезопасить роль
      permissions: permissions,
      branchId: branchId,
      branchName: branchName, // Теперь здесь будет null, если филиала нет, и ошибки не будет
    };

    return {
      accessToken: this.jwtService.sign(payload),
    };
  }

  async getAccessTokenByPassword(
    password: string,
    departmentName: string,
  ): Promise<{ accessToken: string }> {
    const user = await this.usersService.findByPassword(password);

    if (!user) {
      throw new UnauthorizedException('Пользователь не найден');
    }

    const department = await this.departmentsService.validateForBranch(
      user.branchId,
      departmentName,
    );
    const permissions = await this.usersService.getPermissionsForUser(user.id);

    const payload = {
      login: user.login,
      sub: user.id,
      roleName: user.role.name,
      permissions: permissions,
      branchId: user.branchId || null,
      departmentName: department.name,
    };

    return {
      accessToken: this.jwtService.sign(payload),
    };
  }

  async checkPasswordForBranch(password: string): Promise<{
    branchId: number | null;
    branchName: string | null;
    departments: string[];
  }> {
    const user = await this.usersService.findByPassword(password);

    if (!user) {
      throw new UnauthorizedException('Неверный пароль');
    }

    const departments = user.branchId
      ? await this.departmentsService.findByBranch(user.branchId)
      : [];

    return {
      branchId: user.branchId,
      branchName: user.branch?.name || null,
      departments: departments.map((department) => department.name),
    };
  }
}
