// src/features/permissions/permissions.service.ts
import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Permission } from './entities/permission.entity';
import { DEFAULT_PERMISSIONS } from '@/common/constants/permissions.constants';

@Injectable()
export class PermissionsService implements OnModuleInit {
  constructor(
    @InjectRepository(Permission)
    private permissionsRepository: Repository<Permission>,
  ) {}

  async onModuleInit() {
    await this.seedPermissions();
  }

  private async seedPermissions(): Promise<void> {
    console.log('Проверка и создание предопределенных разрешений...');
    
    for (const permData of DEFAULT_PERMISSIONS) {
      const existingPerm = await this.permissionsRepository.findOne({ 
        where: { name: permData.name } 
      });

      if (!existingPerm) {
        const newPerm = this.permissionsRepository.create(permData);
        await this.permissionsRepository.save(newPerm);
        console.log(`[SEED] Разрешение "${permData.name}" создано.`);
      }
    }
  }

  findAll(): Promise<Permission[]> {
    return this.permissionsRepository.find();
  }

  findByName(name: string): Promise<Permission | null> {
    return this.permissionsRepository.findOne({ where: { name } });
  }
}