import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull, Equal } from 'typeorm';
import { Test } from './entities/test.entity';
import { CreateTestDto } from './dto/create-test.dto';
import { UpdateTestDto } from './dto/update-test.dto';
import { RoleNames } from '@/common/constants/roles.constants'; // Импорт Enum

interface UserTokenPayload {
  id: number;
  roleName: string;
  branchId: number | null;
}

@Injectable()
export class TestsService {
  constructor(
    @InjectRepository(Test)
    private testsRepository: Repository<Test>,
  ) {}

  private calculateMetadata(dto: CreateTestDto | UpdateTestDto) {
    let totalQuestions = 0;
    const groupNames: string[] = [];

    if (dto.groups) {
      for (const group of dto.groups) {
        groupNames.push(group.name);
        if (group.questions) {
          totalQuestions += group.questions.length;
        }
      }
    }
    return { totalQuestions, groupNames };
  }

  async create(
    createTestDto: CreateTestDto,
    user: UserTokenPayload,
    isGlobal: boolean = false,
  ): Promise<Test> {
    const { totalQuestions, groupNames } =
      this.calculateMetadata(createTestDto);

    let assignedBranchId: number | null = null;

    if (user.roleName === RoleNames.SUPER_ADMIN && isGlobal) {
      assignedBranchId = null;
    } else if (user.roleName !== RoleNames.SUPER_ADMIN) {
      assignedBranchId = user.branchId;
    }

    if (!assignedBranchId && user.roleName !== RoleNames.SUPER_ADMIN) {
      throw new NotFoundException(
        'Пользователь должен быть привязан к филиалу для создания локального теста.',
      );
    }

    const newTest = this.testsRepository.create({
      title: createTestDto.title,
      createdById: user.id,
      questionsCount: totalQuestions,
      groupsNames: groupNames,
      branchId: assignedBranchId,

      groups: createTestDto.groups.map((groupDto) => ({
        ...groupDto,
        questions: groupDto.questions.map((questionDto) => ({
          ...questionDto,
          answers: questionDto.answers,
        })),
      })) as any,
    });

    return this.testsRepository.save(newTest);
  }

  findAll(user: UserTokenPayload): Promise<Test[]> {
    if (user.roleName === RoleNames.SUPER_ADMIN) {
      return this.testsRepository.find({ relations: ['createdBy', 'branch'] });
    }

    const userBranchId = user.branchId;

    if (!userBranchId) {
      const whereCondition = [{ branchId: IsNull() }];
      return this.testsRepository.find({
        where: whereCondition,
        relations: ['createdBy', 'branch'],
      });
    }
    const whereCondition = [
      { branchId: Equal(userBranchId) },
      { branchId: IsNull() },
    ];

    return this.testsRepository.find({
      where: whereCondition,
      relations: ['createdBy', 'branch'],
    });
  }

  async find(testId: number): Promise<Test[]> {
    return this.testsRepository.find({
      where: { id: testId },
      relations: [
        'createdBy',
        'branch',
        'groups',
        'groups.questions',
        'groups.questions.answers',
      ],
    });
  }

  async findOneWithRelations(
    id: number,
    user: UserTokenPayload,
  ): Promise<Test> {
    if (user.roleName === RoleNames.SUPER_ADMIN) {
      const test = await this.testsRepository.findOne({
        where: { id },
        relations: ['groups', 'groups.questions', 'groups.questions.answers'],
      });

      if (!test) {
        throw new NotFoundException(`Тест с ID ${id} не найден.`);
      }
      return test;
    }

    const userBranchId = user.branchId;
    if (!userBranchId) {
      const test = await this.testsRepository.findOne({
        where: { id: id, branchId: IsNull() },
        relations: ['groups', 'groups.questions', 'groups.questions.answers'],
      });
      if (!test) {
        throw new NotFoundException(
          `Тест с ID ${id} не найден или недоступен.`,
        );
      }
      return test;
    }

    const whereCondition = [
      { id: id, branchId: Equal(userBranchId) },
      { id: id, branchId: IsNull() },
    ];

    const test = await this.testsRepository.findOne({
      where: whereCondition,
      relations: ['groups', 'groups.questions', 'groups.questions.answers'],
    });

    if (!test) {
      throw new NotFoundException(`Тест с ID ${id} не найден или недоступен.`);
    }
    return test;
  }

  async update(
    id: number,
    updateTestDto: UpdateTestDto,
    user: UserTokenPayload,
  ): Promise<Test> {
    const test = await this.findOneWithRelations(id, user);

    if (updateTestDto.groups) {
      const { totalQuestions, groupNames } =
        this.calculateMetadata(updateTestDto);

      test.questionsCount = totalQuestions;
      test.groupsNames = groupNames;

      test.groups = updateTestDto.groups.map((groupDto) => {
        return this.testsRepository.manager.create(
          'test_groups',
          groupDto,
        ) as any;
      });
    }

    if (updateTestDto.title) {
      test.title = updateTestDto.title;
    }

    return this.testsRepository.save(test);
  }

  async remove(id: number, user: UserTokenPayload): Promise<void> {
    await this.findOneWithRelations(id, user);

    const result = await this.testsRepository.delete(id);

    if (result.affected === 0) {
      throw new NotFoundException(`Тест с ID ${id} не найден.`);
    }
  }
}
