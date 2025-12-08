import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Injectable } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import * as dotenv from 'dotenv';

dotenv.config();

export interface JwtPayload {
  login: string;
  sub: number;
  roleName: string;
  permissions: string[];
  departmentName?: string;
  branchId: string;
  branchName: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private userService: UsersService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET || 'SOME_DEFAULT_SECRET',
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
