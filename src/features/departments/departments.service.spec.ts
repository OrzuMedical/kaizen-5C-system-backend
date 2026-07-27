import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { RoleNames } from '@/common/constants/roles.constants';
import { Branch } from '../branches/entities/branch.entity';
import { Department } from './entities/department.entity';
import { DepartmentsService } from './departments.service';

describe('DepartmentsService', () => {
  const branch = {
    id: 2,
    name: 'Чиноз',
  } as Branch;

  const makeService = () => {
    const departmentsRepository = {
      findOne: jest.fn(),
      create: jest.fn(
        (value: Partial<Department>): Department => value as Department,
      ),
      save: jest.fn((value: Department) =>
        Promise.resolve({ id: 1, ...value } as Department),
      ),
      find: jest.fn(),
      upsert: jest.fn(),
    };
    const branchesRepository = {
      findOne: jest.fn(),
    };

    return {
      service: new DepartmentsService(
        departmentsRepository as unknown as Repository<Department>,
        branchesRepository as unknown as Repository<Branch>,
      ),
      departmentsRepository,
      branchesRepository,
    };
  };

  it('creates a department for the selected branch as admin', async () => {
    const { service, departmentsRepository, branchesRepository } =
      makeService();
    branchesRepository.findOne.mockResolvedValue(branch);
    departmentsRepository.findOne.mockResolvedValue(null);

    const department = await service.create(
      { name: '  Новое отделение  ', branchId: branch.id },
      {
        roleName: RoleNames.ADMIN,
        branchId: null,
      },
    );

    expect(departmentsRepository.create).toHaveBeenCalledWith({
      name: 'Новое отделение',
      branchId: branch.id,
      branch,
    });
    expect(department.name).toBe('Новое отделение');
  });

  it('rejects duplicate department names inside one branch', async () => {
    const { service, departmentsRepository, branchesRepository } =
      makeService();
    branchesRepository.findOne.mockResolvedValue(branch);
    departmentsRepository.findOne.mockResolvedValue({
      id: 4,
      name: 'Регистратура',
      branchId: branch.id,
    });

    await expect(
      service.create(
        { name: 'Регистратура', branchId: branch.id },
        {
          roleName: RoleNames.ADMIN,
          branchId: null,
        },
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('validates that a selected department belongs to the user branch', async () => {
    const { service, departmentsRepository } = makeService();
    departmentsRepository.findOne.mockResolvedValue(null);

    await expect(
      service.validateForBranch(branch.id, 'Другое отделение'),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(departmentsRepository.findOne).toHaveBeenCalledWith({
      where: {
        branchId: branch.id,
        name: 'Другое отделение',
      },
    });
  });
});
