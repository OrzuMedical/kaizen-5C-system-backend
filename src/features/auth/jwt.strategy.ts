import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Injectable } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { ConfigService } from '@nestjs/config';

export interface JwtPayload {
  login: string;
  sub: number;
  roleName: string;
  permissions: string[];
  departmentName?: string;
  branchId: number | null;
  branchName: string | null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private userService: UsersService,
    configService: ConfigService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    return {
      id: payload.sub,
      login: payload.login,
      roleName: payload.roleName,
      permissions: payload.permissions,
      departmentName: payload.departmentName,
      branchId: payload.branchId,
      branchName: payload.branchName,
    };
  }
}
