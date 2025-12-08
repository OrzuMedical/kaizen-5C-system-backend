import {
  Injectable,
  NotFoundException,
  ConflictException,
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
  constructor(
    @InjectRepository(Role)
    private rolesRepository: Repository<Role>,
    private permissionsService: PermissionsService,
  ) {}

  async onModuleInit() {
    await this.seedPredefinedRoles();
  }

  private async seedPredefinedRoles(): Promise<void> {
    console.log('Проверка и создание предопределенных ролей...');

    // 1. Создание самих ролей, если их нет
    for (const roleData of PREDEFINED_ROLES) {
      const existingRole = await this.rolesRepository.findOne({
        where: { name: roleData.name },
      });
      if (!existingRole) {
        const newRole = this.rolesRepository.create(roleData);
        await this.rolesRepository.save(newRole);
        console.log(`[SEED] Роль "${roleData.name}" создана.`);
      }
    }

    // 2. Настройка прав для SUPER_ADMIN (Все права)
    const superAdminRole = await this.rolesRepository.findOne({
      where: { name: RoleNames.SUPER_ADMIN },
      relations: ['permissions'],
    });

    if (superAdminRole && superAdminRole.permissions.length === 0) {
      const allPermissions = await this.permissionsService.findAll();
      const allPermissionNames = allPermissions.map((p) => p.name);
      await this.addPermissionsToRole(superAdminRole.id, allPermissionNames);
      console.log('[SEED] Роли "super_admin" присвоены все разрешения.');
    }

    // 3. Настройка прав для USER (Только прохождение)
    const userRole = await this.rolesRepository.findOne({
      where: { name: RoleNames.USER },
      relations: ['permissions'],
    });

    if (userRole) {
      const requiredUserPermissions = [
        PermissionNames.TEST_ATTEMPT_START, // Начать тест
        PermissionNames.TEST_ATTEMPT_SUBMIT, // Отправить ответы
        PermissionNames.TEST_ATTEMPT_READ_OWN, // Посмотреть свой результат
      ];

      const permissionsToAdd = requiredUserPermissions.filter(
        (permName) => !userRole.permissions.some((p) => p.name === permName),
      );

      if (permissionsToAdd.length > 0) {
        await this.addPermissionsToRole(userRole.id, permissionsToAdd);
        console.log(
          `[SEED] Роли "${RoleNames.USER}" присвоены права на прохождение тестов.`,
        );
      }
    }

    // ⭐️ 4. Настройка прав для FILIAL (Управление пользователями и просмотр ответов)
    const filialRole = await this.rolesRepository.findOne({
      where: { name: RoleNames.FILIAL },
      relations: ['permissions'],
    });

    if (filialRole) {
      const requiredFilialPermissions = [
        // Управление пользователями
        PermissionNames.USER_CREATE,
        PermissionNames.USER_READ,
        // Просмотр аналитики и ответов на тесты
        PermissionNames.ANALYTICS_READ_BRANCH, // Общий отчет по филиалу
        PermissionNames.ANALYTICS_READ_USER, // Детальные ответы конкретного пользователя
      ];

      const permissionsToAdd = requiredFilialPermissions.filter(
        (permName) => !filialRole.permissions.some((p) => p.name === permName),
      );

      if (permissionsToAdd.length > 0) {
        await this.addPermissionsToRole(filialRole.id, permissionsToAdd);
        console.log(
          `[SEED] Роли "${RoleNames.FILIAL}" присвоены права на управление пользователями и аналитику.`,
        );
      }
    }

    console.log('Инициализация ролей завершена.');
  }

  // --- Вспомогательные методы ---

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
      } else {
        console.warn(`Разрешение "${name}" не найдено в БД.`);
      }
    }

    // Добавляем новые права к существующим
    role.permissions = [...role.permissions, ...permissions];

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
