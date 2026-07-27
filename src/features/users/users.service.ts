import {
  Injectable,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { RolesService } from '../roles/roles.service';
import { BranchesService } from '../branches/branches.service';
import { SUPER_ADMIN_CREDENTIALS } from '@/common/constants/users.constants';
import * as bcrypt from 'bcryptjs';
import { RoleNames } from '@/common/constants/roles.constants';
import { UpdateUserDto } from './dto/update-user.dto';

interface UserTokenPayload {
  id: number;
  roleName: string;
  branchId: number | null;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    private rolesService: RolesService,
    private branchesService: BranchesService,
  ) {}

  async onModuleInit() {
    await this.seedSuperAdmin();
  }

  async create(createUserDto: CreateUserDto): Promise<User> {
    const { login, password, branchId, roleId, ...rest } = createUserDto; // Деструктурируем

    const existingUser = await this.usersRepository.findOne({
      where: { login },
    });
    if (existingUser) {
      throw new ConflictException('Пользователь с таким email уже существует.');
    }

    try {
      let roleToAssign;

      if (roleId) {
        roleToAssign = await this.rolesService.findOne(roleId);
        if (!roleToAssign) {
          throw new NotFoundException(`Роль с ID ${roleId} не найдена.`);
        }
      } else {
        roleToAssign = await this.rolesService.findByName('user');
        if (!roleToAssign) {
          throw new InternalServerErrorException(
            'Роль "user" не найдена. Проверьте инициализацию ролей.',
          );
        }
      }

      if (branchId) {
        try {
          await this.branchesService.findOne(branchId);
        } catch (e) {
          throw new NotFoundException(`Филиал с ID ${branchId} не найден.`);
        }
      }

      const newUser = this.usersRepository.create({
        ...rest,
        login,
        password,
        role: roleToAssign,
        branchId: branchId || null,
      });

      return await this.usersRepository.save(newUser);
    } catch (error) {
      // Ловим ошибки валидации и NotFound, перебрасываем
      if (
        error instanceof ConflictException ||
        error instanceof NotFoundException
      )
        throw error;

      // Логируем и перебрасываем общую ошибку сервера
      console.error('Error creating user:', error);
      throw new InternalServerErrorException(
        'Ошибка при создании пользователя.',
      );
    }
  }

  async findAll(requestingUser: UserTokenPayload): Promise<Partial<User>[]> {
    const isSuperAdmin = requestingUser.roleName === RoleNames.SUPER_ADMIN;

    const whereCondition: any = {};
    const selectFields: (keyof User)[] = [
      'id',
      'login',
      'firstName',
      'role',
      'branch',
      'createdAt',
    ];

    if (!isSuperAdmin) {
      if (!requestingUser.branchId) {
        return [];
      }
      whereCondition.branchId = requestingUser.branchId;
    }

    if (isSuperAdmin || requestingUser.roleName === RoleNames.ADMIN) {
      selectFields.push('password'); // Оставлено закомментированным для безопасности
    }

    const users = await this.usersRepository.find({
      where: whereCondition,
      relations: ['role', 'branch'],
      select: selectFields,
    });

    return users.map((user) => {
      if (!selectFields.includes('password')) {
        const { password, ...safeUser } = user;
        return safeUser;
      }
      return user;
    }) as Partial<User>[];
  }

  async findByLogin(login: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { login },
      select: [
        'id',
        'login',
        'password',
        'firstName',
        'roleId',
        'branchId',
        'branch',
      ],
      relations: ['role', 'branch'],
    });
  }

  async findByPassword(password: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { password },
      select: [
        'id',
        'login',
        'password',
        'firstName',
        'roleId',
        'branchId',
        'branch',
      ],
      relations: ['role', 'branch'],
    });
  }

  async getPermissionsForUser(userId: number): Promise<string[]> {
    const user = await this.usersRepository.findOne({
      where: { id: userId },
      relations: ['role', 'role.permissions'],
    });

    if (!user || !user.role) {
      return [];
    }

    const permissions = user.role.permissions;

    if (!permissions || permissions.length === 0) {
      return [];
    }

    return permissions.map((p) => p.name);
  }

  async update(
    id: number,
    updateUserDto: UpdateUserDto,
    requestingUser: UserTokenPayload,
  ): Promise<User> {
    const user = await this.usersRepository.findOne({ where: { id } });

    if (!user) {
      throw new NotFoundException(`Пользователь с ID ${id} не найден`);
    }

    // Проверка прав: если не супер-админ, можно редактировать только свой филиал
    const isSuperAdmin = requestingUser.roleName === RoleNames.SUPER_ADMIN;
    if (!isSuperAdmin && requestingUser.branchId !== user.branchId) {
      throw new ConflictException(
        'Вы не можете редактировать пользователя другого филиала',
      );
    }

    // Если меняется логин, проверяем, не занят ли он
    if (updateUserDto.login && updateUserDto.login !== user.login) {
      const existingUser = await this.usersRepository.findOne({
        where: { login: updateUserDto.login },
      });
      if (existingUser) {
        throw new ConflictException(
          'Пользователь с таким логином уже существует',
        );
      }
    }

    // Если передан пароль, хешируем его. Если пустой - удаляем из DTO, чтобы не перезаписать
    if (updateUserDto.password) {
      const salt = await bcrypt.genSalt(10);
      updateUserDto.password = await bcrypt.hash(updateUserDto.password, salt);
    } else {
      delete updateUserDto.password;
    }

    // Обновляем роль, если передана
    if (updateUserDto.roleId) {
      const role = await this.rolesService.findOne(updateUserDto.roleId);
      if (!role) throw new NotFoundException('Роль не найдена');
      user.role = role;
    }

    // Обновляем филиал, если передан
    if (updateUserDto.branchId) {
      const branch = await this.branchesService.findOne(updateUserDto.branchId);
      if (!branch) throw new NotFoundException('Филиал не найден');
      user.branch = branch;
    }

    // Мержим изменения
    const updatedUser = this.usersRepository.merge(user, updateUserDto);

    return this.usersRepository.save(updatedUser);
  }

  async delete(
    requestingUser: UserTokenPayload,
    id: number,
  ): Promise<{ message: string }> {
    const isSuperAdmin = requestingUser.roleName === RoleNames.SUPER_ADMIN;

    const deleteCondition: any = {
      id: Number(id),
    };

    if (Number(id) === requestingUser.id) {
      throw new ConflictException('Вы не можете удалить собственный аккаунт.');
    }

    if (!isSuperAdmin) {
      if (!requestingUser.branchId) {
        return { message: 'Нет прав: у вас не указан филиал.' };
      }
      deleteCondition.branchId = requestingUser.branchId;
    }

    const deleteResult = await this.usersRepository.delete(deleteCondition);

    if (deleteResult.affected === 0) {
      throw new NotFoundException(
        'Пользователь не найден или у вас нет прав на его удаление.',
      );
    }

    return {
      message: `Удалено пользователей: ${deleteResult.affected}`,
    };
  }

  private async seedSuperAdmin(): Promise<void> {
    console.log('Проверка и создание Super Admin пользователя...');

    const { login, password, firstName } = SUPER_ADMIN_CREDENTIALS;

    const existingUser = await this.usersRepository.findOne({
      where: { login },
    });

    if (!existingUser) {
      try {
        const superAdminRole =
          await this.rolesService.findByName('super_admin');
        if (!superAdminRole) {
          console.error(
            'Не удалось создать Super Admin: Роль "super_admin" не найдена.',
          );
          return;
        }

        const newUser = this.usersRepository.create({
          login,
          firstName,
          password,
          role: superAdminRole,
          branchId: null,
        });

        await this.usersRepository.save(newUser);
      } catch (error) {
        console.error('Ошибка при сидинге Super Admin:', error.message);
      }
    } else {
      console.log(`[SEED] Пользователь Super Admin (${login}) уже существует.`);
    }
  }
}
