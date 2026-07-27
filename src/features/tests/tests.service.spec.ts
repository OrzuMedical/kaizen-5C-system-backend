import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { TestsService } from './tests.service';
import { Test } from './entities/test.entity';
import { RoleNames } from '@/common/constants/roles.constants';

describe('TestsService department access', () => {
  let repository: Pick<Repository<Test>, 'findOne'>;
  let service: TestsService;

  const makeTest = (overrides: Partial<Test> = {}): Test =>
    ({
      id: 10,
      title: '5C',
      branchId: 2,
      departmentNames: ['Регистратура', 'Лаборатория'],
      groups: [
        {
          id: 'group-active',
          name: 'Active',
          isActive: true,
          questions: [
            {
              id: 'question-active',
              text: 'Question',
              type: 'single',
              points: 1,
              isActive: true,
              answers: [
                {
                  id: 'answer-active',
                  text: 'Yes',
                  isCorrect: true,
                  isActive: true,
                },
                {
                  id: 'answer-inactive',
                  text: 'Old',
                  isCorrect: false,
                  isActive: false,
                },
              ],
            },
            {
              id: 'question-inactive',
              text: 'Old question',
              type: 'single',
              points: 1,
              isActive: false,
              answers: [],
            },
          ],
        },
        {
          id: 'group-inactive',
          name: 'Old group',
          isActive: false,
          questions: [],
        },
      ],
      ...overrides,
    }) as Test;

  beforeEach(() => {
    repository = {
      findOne: jest.fn(),
    };
    service = new TestsService(repository as Repository<Test>);
  });

  it('allows an assigned department and hides archived structure', async () => {
    jest.mocked(repository.findOne).mockResolvedValue(makeTest());

    const test = await service.findOneForAttempt(10, {
      id: 7,
      roleName: RoleNames.USER,
      branchId: 2,
      departmentName: 'Регистратура',
    });

    expect(test.groups).toHaveLength(1);
    expect(test.groups[0].questions).toHaveLength(1);
    expect(test.groups[0].questions[0].answers).toHaveLength(1);
  });

  it('rejects a department that is not assigned to the test', async () => {
    jest.mocked(repository.findOne).mockResolvedValue(makeTest());

    await expect(
      service.findOneForAttempt(10, {
        id: 7,
        roleName: RoleNames.USER,
        branchId: 2,
        departmentName: 'Массаж',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('requires a selected department before an attempt', async () => {
    jest.mocked(repository.findOne).mockResolvedValue(makeTest());

    await expect(
      service.findOneForAttempt(10, {
        id: 7,
        roleName: RoleNames.USER,
        branchId: 2,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('keeps legacy tests without assignments available to every department', async () => {
    jest
      .mocked(repository.findOne)
      .mockResolvedValue(makeTest({ departmentNames: [] }));

    await expect(
      service.findOneForAttempt(10, {
        id: 7,
        roleName: RoleNames.USER,
        branchId: 2,
        departmentName: 'Массаж',
      }),
    ).resolves.toBeDefined();
  });

  it('rejects a local test from another branch', async () => {
    jest.mocked(repository.findOne).mockResolvedValue(makeTest());

    await expect(
      service.findOneForAttempt(10, {
        id: 7,
        roleName: RoleNames.USER,
        branchId: 3,
        departmentName: 'Регистратура',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('updates test metadata and the active question structure for an admin', async () => {
    const test = makeTest();
    const testRepository = { update: jest.fn() };
    const groupRepository = { update: jest.fn() };
    const questionRepository = { update: jest.fn() };
    const answerRepository = { update: jest.fn() };
    const manager = {
      getRepository: jest.fn((entity) => {
        if (entity === Test) return testRepository;
        if (entity.name === 'TestGroup') return groupRepository;
        if (entity.name === 'Question') return questionRepository;
        return answerRepository;
      }),
    } as any;
    manager.transaction = jest.fn(
      (callback: (transactionManager: typeof manager) => unknown) =>
        callback(manager),
    );

    const editableRepository = {
      findOne: jest.fn().mockResolvedValue(test),
      manager,
    } as unknown as Repository<Test>;
    const editableService = new TestsService(editableRepository);

    await editableService.update(
      10,
      {
        title: 'Updated 5C',
        departmentNames: ['Регистратура'],
        groups: [
          {
            id: 'group-active',
            name: 'Updated group',
            questions: [
              {
                id: 'question-active',
                text: 'Updated question',
                type: 'single',
                points: 2,
                answers: [
                  {
                    id: 'answer-active',
                    text: 'Correct',
                    isCorrect: true,
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: 1,
        roleName: RoleNames.ADMIN,
        branchId: 2,
      },
    );

    expect(testRepository.update).toHaveBeenCalledWith(
      { id: 10 },
      expect.objectContaining({
        title: 'Updated 5C',
        departmentNames: ['Регистратура'],
        questionsCount: 1,
        groupsNames: ['Updated group'],
      }),
    );
    expect(groupRepository.update).toHaveBeenCalledWith(
      { id: 'group-active' },
      expect.objectContaining({ name: 'Updated group', isActive: true }),
    );
    expect(questionRepository.update).toHaveBeenCalledWith(
      { id: 'question-active' },
      expect.objectContaining({ text: 'Updated question', points: 2 }),
    );
    expect(answerRepository.update).toHaveBeenCalledWith(
      { id: 'answer-active' },
      expect.objectContaining({ text: 'Correct', isCorrect: true }),
    );
  });
});
