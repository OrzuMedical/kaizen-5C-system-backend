import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger, // Добавляем Logger для красивых логов
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from './entities/role.entity';
import { CreateRoleDto } from './dto/create-role.dto';
import {
  PREDEFINED_ROLES,
  RoleNames,
} from '@/common/constants/roles.constants';
import { PermissionsService } from '../permissions/permissions.service';
import { Permission } from '../permissions/entities/permission.entity';
import { PermissionNames } from '@/common/constants/permissions.constants';

@Injectable()
export class RolesService {
  private readonly logger = new Logger(RolesService.name);

  constructor(
    @InjectRepository(Role)
    private rolesRepository: Repository<Role>,
    private permissionsService: PermissionsService,
  ) {}

  async onModuleInit() {
    await this.seedPredefinedRoles();
  }

  private async seedPredefinedRoles(): Promise<void> {
    this.logger.log('Проверка и синхронизация ролей...');

    // 1. Создание самих ролей, если их нет
    for (const roleData of PREDEFINED_ROLES) {
      const existingRole = await this.rolesRepository.findOne({
        where: { name: roleData.name },
      });
      if (!existingRole) {
        const newRole = this.rolesRepository.create(roleData);
        await this.rolesRepository.save(newRole);
        this.logger.log(`[SEED] Роль "${roleData.name}" создана.`);
      }
    }

    // --- 2. СИНХРОНИЗАЦИЯ ПРАВ SUPER_ADMIN (Динамическая) ---
    // Цель: У Супер-админа ВСЕГДА должны быть ВСЕ права, существующие в системе.
    const superAdminRole = await this.rolesRepository.findOne({
      where: { name: RoleNames.SUPER_ADMIN },
      relations: ['permissions'],
    });

    if (superAdminRole) {
      // Получаем абсолютно все права, которые есть в БД
      const allPermissions = await this.permissionsService.findAll();
      
      // Находим права, которых НЕТ у админа
      const missingPermissions = allPermissions.filter(
        (perm) => !superAdminRole.permissions.some((p) => p.id === perm.id),
      );

      if (missingPermissions.length > 0) {
        // Добавляем только недостающие
        superAdminRole.permissions = [
          ...superAdminRole.permissions,
          ...missingPermissions,
        ];
        await this.rolesRepository.save(superAdminRole);
        
        this.logger.log(
          `[SEED] SuperAdmin: добавлено ${missingPermissions.length} новых прав (в т.ч. ${missingPermissions.map(p => p.name).join(', ')}).`,
        );
      }
    }

    // --- 3. СИНХРОНИЗАЦИЯ ПРАВ USER ---
    const userRole = await this.rolesRepository.findOne({
      where: { name: RoleNames.USER },
      relations: ['permissions'],
    });

    if (userRole) {
      const requiredUserPermissions = [
        PermissionNames.TEST_ATTEMPT_START,
        PermissionNames.TEST_ATTEMPT_SUBMIT,
        PermissionNames.TEST_ATTEMPT_READ_OWN,
      ];

      await this.syncRolePermissions(userRole, requiredUserPermissions);
    }

    // --- 4. СИНХРОНИЗАЦИЯ ПРАВ ADMIN ---
    const adminRole = await this.rolesRepository.findOne({
      where: { name: RoleNames.ADMIN },
      relations: ['permissions'],
    });

    if (adminRole) {
      const requiredAdminPermissions = [
        PermissionNames.BRANCH_READ,
        PermissionNames.DEPARTMENT_CREATE,
        PermissionNames.DEPARTMENT_READ,
        PermissionNames.TEST_CREATE,
        PermissionNames.TEST_READ,
        PermissionNames.TEST_UPDATE,
      ];

      await this.syncRolePermissions(adminRole, requiredAdminPermissions);
    }

    // --- 5. СИНХРОНИЗАЦИЯ ПРАВ FILIAL ---
    const filialRole = await this.rolesRepository.findOne({
      where: { name: RoleNames.FILIAL },
      relations: ['permissions'],
    });

    if (filialRole) {
      const requiredFilialPermissions = [
        PermissionNames.USER_CREATE,
        PermissionNames.USER_READ,
        PermissionNames.ANALYTICS_READ_BRANCH,
        PermissionNames.ANALYTICS_READ_USER,
        // Если вы хотите, чтобы Филиал тоже мог удалять тесты, добавьте сюда:
        // PermissionNames.TEST_ATTEMPT_DELETE 
      ];

      await this.syncRolePermissions(filialRole, requiredFilialPermissions);
    }

    this.logger.log('Инициализация ролей и прав завершена.');
  }

  /**
   * Универсальный метод для проверки и добавления прав роли
   * Не удаляет старые права, только добавляет недостающие обязательные.
   */
  private async syncRolePermissions(role: Role, requiredPermNames: string[]) {
    // Фильтруем названия прав, которых еще нет у роли
    const missingPermNames = requiredPermNames.filter(
      (reqName) => !role.permissions.some((p) => p.name === reqName),
    );

    if (missingPermNames.length > 0) {
      const permissionsToAdd: Permission[] = [];
      
      for (const name of missingPermNames) {
        const perm = await this.permissionsService.findByName(name);
        if (perm) {
          permissionsToAdd.push(perm);
        } else {
          this.logger.warn(`[SEED] Внимание: Право "${name}" требуется для роли "${role.name}", но не найдено в БД.`);
        }
      }

      if (permissionsToAdd.length > 0) {
        role.permissions = [...role.permissions, ...permissionsToAdd];
        await this.rolesRepository.save(role);
        this.logger.log(
          `[SEED] Роль "${role.name}": добавлены права [${permissionsToAdd.map(p => p.name).join(', ')}]`,
        );
      }
    }
  }

  // --- Остальные методы (CRUD) остаются без изменений ---

  async addPermissionsToRole(
    roleId: number,
    permissionNames: string[],
  ): Promise<Role> {
    const role = await this.findOne(roleId);

    const permissions: Permission[] = [];
    for (const name of permissionNames) {
      const perm = await this.permissionsService.findByName(name);
      if (perm) {
        permissions.push(perm);
      }
    }
    
    // Избегаем дубликатов при ручном добавлении
    const newPermissions = permissions.filter(
         newP => !role.permissions.some(existP => existP.id === newP.id)
    );

    role.permissions = [...role.permissions, ...newPermissions];
    return this.rolesRepository.save(role);
  }

  async create(createRoleDto: CreateRoleDto): Promise<Role> {
    const existingRole = await this.rolesRepository.findOne({
      where: { name: createRoleDto.name },
    });

    if (existingRole) {
      throw new ConflictException(
        `Роль с именем "${createRoleDto.name}" уже существует.`,
      );
    }

    const newRole = this.rolesRepository.create(createRoleDto);
    return this.rolesRepository.save(newRole);
  }

  async findAll(currentUser: any): Promise<Role[]> {
    if (currentUser.roleName === RoleNames.FILIAL) {
      return this.rolesRepository.find({
        where: { name: RoleNames.USER },
      });
    }

    return this.rolesRepository.find();
  }

  async findOne(id: number): Promise<Role> {
    const role = await this.rolesRepository.findOne({
      where: { id },
      relations: ['permissions'],
    });

    if (!role) {
      throw new NotFoundException(`Роль с ID ${id} не найдена.`);
    }
    return role;
  }

  async findByName(name: string): Promise<Role> {
    const role = await this.rolesRepository.findOne({ where: { name } });

    if (!role) {
      throw new NotFoundException(`Роль с именем "${name}" не найдена.`);
    }
    return role;
  }

  async remove(id: number): Promise<void> {
    const result = await this.rolesRepository.delete(id);
    if (result.affected === 0) {
      throw new NotFoundException(`Роль с ID ${id} не найдена.`);
    }
  }
}
