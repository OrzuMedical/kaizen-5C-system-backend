import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RoleNames } from '@/common/constants/roles.constants';
import { Branch } from '../branches/entities/branch.entity';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { Department } from './entities/department.entity';
import { findLegacyDepartments } from './legacy-departments.constants';

export interface CurrentUser {
  roleName: RoleNames;
  branchId: number | null;
}

@Injectable()
export class DepartmentsService implements OnModuleInit {
  private readonly logger = new Logger(DepartmentsService.name);

  constructor(
    @InjectRepository(Department)
    private readonly departmentsRepository: Repository<Department>,
    @InjectRepository(Branch)
    private readonly branchesRepository: Repository<Branch>,
  ) {}

  async onModuleInit(): Promise<void> {
    // Идём от филиалов в базе, а не от ключей листа аудита: названия филиалов
    // заводят руками, и точное совпадение строк раньше молча оставляло филиал
    // без участков.
    const branches = await this.branchesRepository.find();

    for (const branch of branches) {
      const departmentNames = findLegacyDepartments(branch.name);

      if (!departmentNames) {
        this.logger.warn(
          `Для филиала «${branch.name}» нет листа участков 5С — ` +
            'отделения нужно завести вручную или добавить название в ' +
            'legacy-departments.constants.ts.',
        );
        continue;
      }

      await this.departmentsRepository.upsert(
        departmentNames.map((name) => ({
          name,
          branchId: branch.id,
        })),
        ['branchId', 'name'],
      );
    }
  }

  async create(
    dto: CreateDepartmentDto,
    user: CurrentUser,
  ): Promise<Department> {
    if (
      user.roleName !== RoleNames.SUPER_ADMIN &&
      user.roleName !== RoleNames.ADMIN
    ) {
      throw new ForbiddenException(
        'Создавать отделения может только администратор.',
      );
    }

    const branch = await this.branchesRepository.findOne({
      where: { id: dto.branchId },
    });
    if (!branch) {
      throw new NotFoundException(`Филиал с ID ${dto.branchId} не найден.`);
    }

    const name = dto.name.trim();
    const existing = await this.departmentsRepository.findOne({
      where: { branchId: branch.id, name },
    });
    if (existing) {
      throw new ConflictException(
        `Отделение «${name}» уже существует в филиале «${branch.name}».`,
      );
    }

    return this.departmentsRepository.save(
      this.departmentsRepository.create({
        name,
        branchId: branch.id,
        branch,
      }),
    );
  }

  findAll(user: CurrentUser, branchId?: number): Promise<Department[]> {
    if (
      user.roleName !== RoleNames.SUPER_ADMIN &&
      user.roleName !== RoleNames.ADMIN
    ) {
      if (!user.branchId) {
        return Promise.resolve([]);
      }
      return this.findByBranch(user.branchId);
    }

    return this.departmentsRepository.find({
      where: branchId ? { branchId } : {},
      order: { branchId: 'ASC', name: 'ASC' },
    });
  }

  findAvailableForTests(user: CurrentUser): Promise<Department[]> {
    if (user.branchId) {
      return this.findByBranch(user.branchId);
    }

    return this.findAll(user);
  }

  findByBranch(branchId: number): Promise<Department[]> {
    return this.departmentsRepository.find({
      where: { branchId },
      order: { name: 'ASC' },
    });
  }

  async validateForBranch(
    branchId: number | null,
    departmentName: string,
  ): Promise<Department> {
    if (!branchId) {
      throw new ForbiddenException('Пользователь не привязан к филиалу.');
    }

    const department = await this.departmentsRepository.findOne({
      where: {
        branchId,
        name: departmentName.trim(),
      },
    });

    if (!department) {
      throw new ForbiddenException(
        'Выбранное отделение не существует в филиале пользователя.',
      );
    }

    return department;
  }
}
