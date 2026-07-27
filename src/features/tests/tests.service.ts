import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  EntityManager,
  Equal,
  In,
  IsNull,
  Repository,
} from 'typeorm';
import { randomBytes } from 'node:crypto';
import { Test } from './entities/test.entity';
import { TestGroup } from './entities/test-group.entity';
import { Question } from './entities/question.entity';
import { Answer } from './entities/answer.entity';
import { CreateTestDto } from './dto/create-test.dto';
import { UpdateTestDto } from './dto/update-test.dto';
import { TestGroupDto } from './dto/test-group.dto';
import { RoleNames } from '@/common/constants/roles.constants';

interface UserTokenPayload {
  id: number;
  roleName: string;
  branchId: number | null;
  departmentName?: string;
}

export type TestListItem = Test & { canEdit: boolean };

@Injectable()
export class TestsService {
  constructor(
    @InjectRepository(Test)
    private readonly testsRepository: Repository<Test>,
  ) {}

  private calculateMetadata(dto: CreateTestDto | UpdateTestDto) {
    let totalQuestions = 0;
    const groupNames: string[] = [];

    if (dto.groups) {
      for (const group of dto.groups) {
        groupNames.push(group.name);
        totalQuestions += group.questions?.length ?? 0;
      }
    }

    return { totalQuestions, groupNames };
  }

  private generateEntityId(): string {
    return randomBytes(10).toString('base64url');
  }

  private normalizeDepartmentNames(departmentNames: string[]): string[] {
    const normalizedNames = Array.from(
      new Set(departmentNames.map((name) => name.trim()).filter(Boolean)),
    );

    if (normalizedNames.length === 0) {
      throw new BadRequestException('Выберите хотя бы одно отделение.');
    }

    return normalizedNames;
  }

  private filterActiveStructure(test: Test): Test {
    test.groups = (test.groups ?? [])
      .filter((group) => group.isActive)
      .map((group) => {
        group.questions = (group.questions ?? [])
          .filter((question) => question.isActive)
          .map((question) => {
            question.answers = (question.answers ?? []).filter(
              (answer) => answer.isActive,
            );
            return question;
          });
        return group;
      });

    return test;
  }

  private async loadTestWithRelations(id: number): Promise<Test> {
    const test = await this.testsRepository.findOne({
      where: { id },
      relations: [
        'createdBy',
        'branch',
        'groups',
        'groups.questions',
        'groups.questions.answers',
      ],
    });

    if (!test) {
      throw new NotFoundException(`Тест с ID ${id} не найден.`);
    }

    return test;
  }

  private assertBranchAccess(test: Test, user: UserTokenPayload): void {
    if (user.roleName === RoleNames.SUPER_ADMIN) {
      return;
    }

    const isGlobal = test.branchId === null;
    const isSameBranch =
      user.branchId !== null && test.branchId === Number(user.branchId);

    if (!isGlobal && !isSameBranch) {
      throw new NotFoundException(
        `Тест с ID ${test.id} не найден или недоступен.`,
      );
    }
  }

  private assertManagementAccess(test: Test, user: UserTokenPayload): void {
    if (user.roleName === RoleNames.SUPER_ADMIN) {
      return;
    }

    const canEditLocalTest =
      user.branchId !== null &&
      test.branchId !== null &&
      test.branchId === Number(user.branchId);

    if (!canEditLocalTest) {
      throw new ForbiddenException(
        'Можно редактировать только тесты своего филиала.',
      );
    }
  }

  private assertDepartmentAccess(test: Test, user: UserTokenPayload): void {
    const departmentName = user.departmentName?.trim();

    if (!departmentName) {
      throw new ForbiddenException(
        'Для прохождения теста необходимо выбрать отделение.',
      );
    }

    // Пустой список оставляет старые тесты доступными всем отделениям.
    if (
      test.departmentNames.length > 0 &&
      !test.departmentNames.includes(departmentName)
    ) {
      throw new ForbiddenException(
        `Тест недоступен для отделения «${departmentName}».`,
      );
    }
  }

  private canEdit(test: Test, user: UserTokenPayload): boolean {
    if (user.roleName === RoleNames.SUPER_ADMIN) {
      return true;
    }

    return (
      user.branchId !== null &&
      test.branchId !== null &&
      test.branchId === Number(user.branchId)
    );
  }

  private async ensureIdIsAvailable(
    repository: Repository<TestGroup | Question | Answer>,
    id: string,
    entityLabel: string,
  ): Promise<void> {
    const exists = await repository.exist({ where: { id } as never });
    if (exists) {
      throw new BadRequestException(
        `${entityLabel} с идентификатором ${id} уже принадлежит другому тесту.`,
      );
    }
  }

  private async syncStructure(
    manager: EntityManager,
    test: Test,
    groupsDto: TestGroupDto[],
  ): Promise<void> {
    const groupRepository = manager.getRepository(TestGroup);
    const questionRepository = manager.getRepository(Question);
    const answerRepository = manager.getRepository(Answer);

    const existingGroups = test.groups ?? [];
    const existingQuestions = existingGroups.flatMap(
      (group) => group.questions ?? [],
    );
    const existingAnswers = existingQuestions.flatMap(
      (question) => question.answers ?? [],
    );

    const groupsById = new Map(existingGroups.map((group) => [group.id, group]));
    const questionsById = new Map(
      existingQuestions.map((question) => [question.id, question]),
    );
    const answersById = new Map(
      existingAnswers.map((answer) => [answer.id, answer]),
    );

    if (existingAnswers.length > 0) {
      await answerRepository.update(
        { id: In(existingAnswers.map((answer) => answer.id)) },
        { isActive: false },
      );
    }
    if (existingQuestions.length > 0) {
      await questionRepository.update(
        { id: In(existingQuestions.map((question) => question.id)) },
        { isActive: false },
      );
    }
    if (existingGroups.length > 0) {
      await groupRepository.update(
        { id: In(existingGroups.map((group) => group.id)) },
        { isActive: false },
      );
    }

    for (const groupDto of groupsDto) {
      const groupId = groupDto.id ?? this.generateEntityId();
      let group = groupsById.get(groupId);

      if (group) {
        await groupRepository.update(
          { id: groupId },
          { name: groupDto.name, isActive: true },
        );
        group.name = groupDto.name;
        group.isActive = true;
      } else {
        await this.ensureIdIsAvailable(
          groupRepository as Repository<TestGroup | Question | Answer>,
          groupId,
          'Группа',
        );
        group = groupRepository.create({
          id: groupId,
          name: groupDto.name,
          isActive: true,
          test,
        });
        group = await groupRepository.save(group);
      }

      for (const questionDto of groupDto.questions) {
        const questionId = questionDto.id ?? this.generateEntityId();
        let question = questionsById.get(questionId);

        if (question) {
          await questionRepository.update(
            { id: questionId },
            {
              text: questionDto.text,
              type: questionDto.type,
              points: questionDto.points,
              isActive: true,
              group,
            },
          );
          question.text = questionDto.text;
          question.type = questionDto.type;
          question.points = questionDto.points;
          question.isActive = true;
          question.group = group;
        } else {
          await this.ensureIdIsAvailable(
            questionRepository as Repository<TestGroup | Question | Answer>,
            questionId,
            'Вопрос',
          );
          question = questionRepository.create({
            id: questionId,
            text: questionDto.text,
            type: questionDto.type,
            points: questionDto.points,
            isActive: true,
            group,
          });
          question = await questionRepository.save(question);
        }

        for (const answerDto of questionDto.answers) {
          const answerId = answerDto.id ?? this.generateEntityId();
          const answer = answersById.get(answerId);

          if (answer) {
            await answerRepository.update(
              { id: answerId },
              {
                text: answerDto.text,
                isCorrect: answerDto.isCorrect,
                isActive: true,
                question,
              },
            );
          } else {
            await this.ensureIdIsAvailable(
              answerRepository as Repository<TestGroup | Question | Answer>,
              answerId,
              'Ответ',
            );
            await answerRepository.save(
              answerRepository.create({
                id: answerId,
                text: answerDto.text,
                isCorrect: answerDto.isCorrect,
                isActive: true,
                question,
              }),
            );
          }
        }
      }
    }
  }

  async create(
    createTestDto: CreateTestDto,
    user: UserTokenPayload,
    isGlobal = false,
  ): Promise<Test> {
    const { totalQuestions, groupNames } =
      this.calculateMetadata(createTestDto);

    let assignedBranchId: number | null = null;

    if (user.roleName === RoleNames.SUPER_ADMIN && isGlobal) {
      assignedBranchId = null;
    } else if (user.roleName !== RoleNames.SUPER_ADMIN) {
      assignedBranchId = user.branchId;
    }

    if (assignedBranchId === null && user.roleName !== RoleNames.SUPER_ADMIN) {
      throw new NotFoundException(
        'Пользователь должен быть привязан к филиалу для создания локального теста.',
      );
    }

    const testId = await this.testsRepository.manager.transaction(
      async (manager) => {
        const testRepository = manager.getRepository(Test);
        const newTest = await testRepository.save(
          testRepository.create({
            title: createTestDto.title,
            createdById: user.id,
            questionsCount: totalQuestions,
            groupsNames: groupNames,
            departmentNames: this.normalizeDepartmentNames(
              createTestDto.departmentNames,
            ),
            branchId: assignedBranchId,
          }),
        );

        await this.syncStructure(manager, newTest, createTestDto.groups);
        return newTest.id;
      },
    );

    return this.findOneWithRelations(testId, user);
  }

  async findAll(user: UserTokenPayload): Promise<TestListItem[]> {
    let tests: Test[];

    if (user.roleName === RoleNames.SUPER_ADMIN) {
      tests = await this.testsRepository.find({
        relations: ['createdBy', 'branch'],
      });
    } else if (!user.branchId) {
      tests = await this.testsRepository.find({
        where: [{ branchId: IsNull() }],
        relations: ['createdBy', 'branch'],
      });
    } else {
      tests = await this.testsRepository.find({
        where: [
          { branchId: Equal(Number(user.branchId)) },
          { branchId: IsNull() },
        ],
        relations: ['createdBy', 'branch'],
      });
    }

    return tests.map((test) =>
      Object.assign(test, { canEdit: this.canEdit(test, user) }),
    );
  }

  async find(testId: number): Promise<Test[]> {
    const tests = await this.testsRepository.find({
      where: { id: testId },
      relations: [
        'createdBy',
        'branch',
        'groups',
        'groups.questions',
        'groups.questions.answers',
      ],
    });

    return tests.map((test) => this.filterActiveStructure(test));
  }

  async findOneWithRelations(
    id: number,
    user: UserTokenPayload,
  ): Promise<Test> {
    const test = await this.loadTestWithRelations(id);
    this.assertBranchAccess(test, user);
    return this.filterActiveStructure(test);
  }

  async findOneForAttempt(
    id: number,
    user: UserTokenPayload,
  ): Promise<Test> {
    const test = await this.loadTestWithRelations(id);
    this.assertBranchAccess(test, user);
    this.assertDepartmentAccess(test, user);
    return this.filterActiveStructure(test);
  }

  async update(
    id: number,
    updateTestDto: UpdateTestDto,
    user: UserTokenPayload,
  ): Promise<Test> {
    const test = await this.loadTestWithRelations(id);
    this.assertManagementAccess(test, user);

    await this.testsRepository.manager.transaction(async (manager) => {
      const testRepository = manager.getRepository(Test);
      const scalarUpdates: Partial<Test> = {};

      if (updateTestDto.title !== undefined) {
        scalarUpdates.title = updateTestDto.title;
      }

      if (updateTestDto.departmentNames !== undefined) {
        scalarUpdates.departmentNames = this.normalizeDepartmentNames(
          updateTestDto.departmentNames,
        );
      }

      if (updateTestDto.groups !== undefined) {
        const { totalQuestions, groupNames } =
          this.calculateMetadata(updateTestDto);
        scalarUpdates.questionsCount = totalQuestions;
        scalarUpdates.groupsNames = groupNames;
        await this.syncStructure(manager, test, updateTestDto.groups);
      }

      if (Object.keys(scalarUpdates).length > 0) {
        await testRepository.update({ id }, scalarUpdates);
      }
    });

    return this.findOneWithRelations(id, user);
  }

  async remove(id: number, user: UserTokenPayload): Promise<void> {
    const test = await this.loadTestWithRelations(id);
    this.assertManagementAccess(test, user);

    const result = await this.testsRepository.delete(id);

    if (result.affected === 0) {
      throw new NotFoundException(`Тест с ID ${id} не найден.`);
    }
  }
}
