// src/common/guards/permissions.guard.ts

import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { UsersService } from '@/features/users/users.service';


@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private userService: UsersService, // Сервис для получения разрешений пользователя
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(), 
      context.getClass(),   
    ]);

    if (!requiredPermissions) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest();
    
    if (!user) {
        return false;
    }

    const userPermissions = await this.userService.getPermissionsForUser(user.id);

    const hasRequiredPermissions = requiredPermissions.every((requiredPerm) => 
        userPermissions.includes(requiredPerm)
    );

    return hasRequiredPermissions;
  }
}