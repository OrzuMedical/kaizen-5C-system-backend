import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Equal, DataSource } from 'typeorm';
import { Solution } from './entities/solution.entity';
import { SolutionAnswer } from './entities/solution-answer.entity';
import { TestsService } from '../tests/tests.service';
import { RoleNames } from '@/common/constants/roles.constants';

// --- ИНТЕРФЕЙСЫ ---

interface UserTokenPayload {
  id: number;
  roleName: string;
  branchId: number | null;
  departmentName?: string;
}

interface SubmitData {
  solutionId: number;
  userId: number;
  departmentName: string;
  answers: {
    questionId: string;
    selectedAnswerIds?: string[] | null;
    userAnswerText?: string | null;
  }[];
}

interface StartAttemptData {
  testId: number;
  userId: number;
  branchId: number | null;
  departmentName: string;
}

@Injectable()
export class SolutionsService {
  constructor(
    @InjectRepository(Solution)
    private solutionsRepository: Repository<Solution>,
    @InjectRepository(SolutionAnswer)
    private answersRepository: Repository<SolutionAnswer>,
    private testsService: TestsService,
    private dataSource: DataSource, // ⭐️ Инжектируем DataSource для транзакций
  ) {}

  // ----------------------------------------------------
  // 1. НАЧАЛО ПОПЫТКИ (START ATTEMPT)
  // ----------------------------------------------------
  async startAttempt(data: StartAttemptData): Promise<Solution> {
    const activeSolution = await this.solutionsRepository.findOne({
      where: {
        userId: data.userId,
        testId: data.testId,
        status: 'in_progress',
      },
    });

    if (activeSolution) {
      return activeSolution;
    }

    const test = await this.testsService.findOneWithRelations(data.testId, {
      id: data.userId,
      roleName: RoleNames.USER,
      branchId: data.branchId,
    });

    if (!test) {
      throw new NotFoundException('Тест не найден или недоступен.');
    }

    const totalPointsPossible = test.groups.reduce((acc, group) => {
      return acc + group.questions.reduce((qAcc, q) => qAcc + q.points, 0);
    }, 0);

    const newSolution = this.solutionsRepository.create({
      testId: test.id,
      userId: data.userId,
      branchId: data.branchId,
      departmentName: data.departmentName,
      totalPointsPossible: totalPointsPossible,
      status: 'in_progress',
    });

    return this.solutionsRepository.save(newSolution);
  }

  // ----------------------------------------------------
  // 2. ОТПРАВКА ОТВЕТОВ (SUBMIT ANSWERS)
  // ----------------------------------------------------
  async submitAnswers(data: SubmitData): Promise<Solution> {
    // 1. Проверки
    const solution = await this.solutionsRepository.findOne({
      where: {
        id: data.solutionId,
        userId: data.userId,
        status: 'in_progress',
      },
      relations: ['test'],
    });

    if (!solution) {
      throw new BadRequestException(
        'Активное решение не найдено или принадлежит другому пользователю.',
      );
    }

    const originalTest = await this.testsService.findOneWithRelations(
      solution.testId,
      {
        id: data.userId,
        roleName: RoleNames.USER,
        branchId: solution.branchId,
      },
    );

    if (!originalTest) {
      throw new InternalServerErrorException(
        'Структура оригинального теста не найдена.',
      );
    }

    // 2. Оценка
    let totalScore = 0;
    const newAnswersData: Partial<SolutionAnswer>[] = [];
    const questionMap = new Map<string, any>();

    originalTest.groups.forEach((g) =>
      g.questions.forEach((q) => questionMap.set(q.id, q)),
    );

    for (const userAnswer of data.answers) {
      const originalQuestion = questionMap.get(userAnswer.questionId);
      if (!originalQuestion) continue;

      let pointsEarned = 0;
      let isCorrect = false;

      // Логика оценки для вопросов с выбором
      if (originalQuestion.type !== 'text') {
        const correctIds = originalQuestion.answers
          .filter((a) => a.isCorrect)
          .map((a) => a.id);

        if (userAnswer.selectedAnswerIds && correctIds.length > 0) {
          const isIdentical =
            userAnswer.selectedAnswerIds.length === correctIds.length &&
            userAnswer.selectedAnswerIds.every((id) => correctIds.includes(id));

          if (isIdentical) {
            pointsEarned = originalQuestion.points;
            isCorrect = true;
          }
        }
      }

      totalScore += pointsEarned;

      // ⭐️ Формируем объект ответа
      newAnswersData.push({
        // Важно: передаем ID через объект связи, чтобы избежать ошибки TS и TypeORM
        solution: { id: solution.id } as Solution,
        questionId: originalQuestion.id,
        selectedAnswerIds: userAnswer.selectedAnswerIds,
        userAnswerText: userAnswer.userAnswerText,
        isCorrect: isCorrect,
        pointsEarned: pointsEarned,
      });
    }

    // 3. ⭐️ ТРАНЗАКЦИЯ СОХРАНЕНИЯ
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // A. Удаляем старые ответы
      // Используем синтаксис связи для удаления
      await queryRunner.manager.delete(SolutionAnswer, {
        solution: { id: solution.id },
      });

      // B. Вставляем новые ответы
      if (newAnswersData.length > 0) {
        await queryRunner.manager.insert(SolutionAnswer, newAnswersData);
      }

      // C. Обновляем Solution
      solution.departmentName = data.departmentName;
      solution.score = totalScore;
      solution.completedAt = new Date();
      solution.status = 'completed';

      const finalSolution = await queryRunner.manager.save(Solution, solution);

      await queryRunner.commitTransaction();
      return finalSolution;
    } catch (err) {
      console.error('TRANSACTION ERROR IN SUBMIT:', err); // ⭐️ Лог ошибки
      await queryRunner.rollbackTransaction();
      throw new InternalServerErrorException(
        `Ошибка при сохранении ответов: ${err.message}`,
      );
    } finally {
      await queryRunner.release();
    }
  }

  // ----------------------------------------------------
  // 3. ПОЛУЧЕНИЕ ДАННЫХ (GET)
  // ----------------------------------------------------
  async getSolutionById(id: number, user: UserTokenPayload): Promise<Solution> {
    const whereCondition: any = { id };

    if (user.roleName !== RoleNames.SUPER_ADMIN) {
      whereCondition.userId = user.id;
    }

    const solution = await this.solutionsRepository.findOne({
      where: whereCondition,
      relations: [
        'test',
        'user',
        'answers',
        'answers.question',
        // ⭐️ ВАЖНО: Добавьте это, чтобы загрузить варианты ответов для сопоставления ID -> Текст
        'answers.question.answers',
      ],
    });

    if (!solution) {
      throw new NotFoundException('Решение не найдено или у вас нет доступа.');
    }
    return solution;
  }

  async getBranchReport(user: UserTokenPayload): Promise<Solution[]> {
    if (user.roleName === RoleNames.SUPER_ADMIN) {
      return this.solutionsRepository.find({ relations: ['test', 'user'] });
    }

    if (!user.branchId) {
      throw new UnauthorizedException(
        'У вас нет доступа к отчетам, так как вы не привязаны к филиалу.',
      );
    }

    return this.solutionsRepository.find({
      where: { branchId: Equal(user.branchId) },
      relations: ['test', 'user'],
      order: { completedAt: 'DESC' },
    });
  }

  async deleteSolution(id: number): Promise<{ message: string }> {
    const solution = await this.solutionsRepository.findOne({
      where: { id },
    });

    if (!solution) {
      throw new NotFoundException('Решение не найдено.');
    }

    await this.solutionsRepository.remove(solution);

    return { message: 'История прохождения успешно удалена' };
  }
}
