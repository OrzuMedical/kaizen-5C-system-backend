import {
  Injectable,
  UnauthorizedException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Solution } from '../solutions/entities/solution.entity';
import { SolutionAnswer } from '../solutions/entities/solution-answer.entity';
import { RoleNames } from '@/common/constants/roles.constants';
import { openai } from '@/config/openai.config';

// --- Interfaces ---
interface UserTokenPayload {
  id: number;
  roleName: string;
  branchId: number | null;
}

interface ReportScope {
  branchId?: number;
}

export interface FrequentError {
  questionText: string;
  incorrectCount: number;
}

interface CacheItem {
  key: string;
  recommendations: string;
  timestamp: number;
}

interface ReportQueryFilters {
  startDate?: string;
  endDate?: string;
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);
  
  // Кэш для AI рекомендаций
  private recommendationCache: CacheItem | null = null;
  private readonly CACHE_TTL_HOURS = 2160; // 90 дней

  constructor(
    @InjectRepository(Solution)
    private solutionsRepository: Repository<Solution>,
    @InjectRepository(SolutionAnswer)
    private answersRepository: Repository<SolutionAnswer>,
  ) {}

  // ----------------------------------------------------
  // 1. HELPER: Определение области видимости (Scope)
  // ----------------------------------------------------
  private getScopeFilter(user: UserTokenPayload): ReportScope {
    if (user.roleName === RoleNames.SUPER_ADMIN) {
      return {};
    }
    if (!user.branchId) {
      throw new UnauthorizedException('Пользователь не привязан к филиалу.');
    }
    return { branchId: user.branchId };
  }

  // ----------------------------------------------------
  // 2. СПИСОК РЕШЕНИЙ ПОЛЬЗОВАТЕЛЯ (ИСТОРИЯ)
  // ----------------------------------------------------
  async getAllSolutionsByUserId(
    targetUserId: number,
    requestingUser: UserTokenPayload,
  ) {
    const isSuperAdmin = requestingUser.roleName === RoleNames.SUPER_ADMIN;
    const isAdmin = requestingUser.roleName === RoleNames.ADMIN || isSuperAdmin;

    const where: any = { userId: targetUserId, status: 'completed' };

    // Проверка прав доступа
    if (!isAdmin) {
      if (targetUserId !== requestingUser.id) {
        throw new UnauthorizedException(
          'Недостаточно прав для просмотра чужих результатов.',
        );
      }
    } else if (requestingUser.branchId) {
      // Если админ филиала смотрит пользователя
      where.branchId = requestingUser.branchId;
    }

    const solutions = await this.solutionsRepository.find({
      where: where,
      order: { completedAt: 'DESC' },
      relations: ['test', 'branch'],
      select: [
        'id',
        'testId',
        'userId',
        'departmentName',
        'score',
        'totalPointsPossible',
        'completedAt',
      ] as (keyof Solution)[],
    });

    if (solutions.length === 0 && !isAdmin) {
      throw new NotFoundException(
        `Для пользователя ID ${targetUserId} не найдено завершенных решений.`,
      );
    }

    return solutions.map((s) => ({
      id: s.id,
      testTitle: s.test.title,
      score: s.score, // Здесь возвращаем полный балл (например, 23 из 25)
      totalPointsPossible: s.totalPointsPossible,
      departmentName: s.departmentName,
      branchName: s.branch?.name || 'Global',
      completedAt: s.completedAt,
    }));
  }

  // ----------------------------------------------------
  // 3. ДЕТАЛИ КОНКРЕТНОГО ТЕСТА (С ОТВЕТАМИ)
  // ----------------------------------------------------
  async getUserTestStats(solutionId: number, user: UserTokenPayload) {
    const scope = this.getScopeFilter(user);

    const where: any = { id: solutionId };

    if (scope.branchId) {
      where.branchId = scope.branchId;
    }
    if (user.roleName !== RoleNames.SUPER_ADMIN) {
      where.userId = user.id;
    }

    const solution = await this.solutionsRepository.findOne({
      where: where,
      relations: ['test', 'user', 'answers', 'answers.question'],
    });

    if (!solution) {
      throw new NotFoundException('Решение не найдено или недоступно.');
    }

    const questionStats = solution.answers.map((answer) => {
      const originalQuestion = answer.question;

      return {
        questionText: originalQuestion?.text || 'Вопрос не найден',
        pointsPossible: originalQuestion?.points || 0,
        pointsEarned: answer.pointsEarned,
        isCorrect: answer.isCorrect,
        userAnswers: answer.selectedAnswerIds,
      };
    });

    return {
      solutionId: solution.id,
      testTitle: solution.test.title,
      score: solution.score,
      totalPointsPossible: solution.totalPointsPossible,
      completionDate: solution.completedAt,
      answers: questionStats,
    };
  }

  // ----------------------------------------------------
  // 4. ОТЧЕТ ПО ФИЛИАЛУ (С 5-БАЛЛЬНОЙ ШКАЛОЙ)
  // ----------------------------------------------------
  async getBranchReport(user: UserTokenPayload, filters: ReportQueryFilters) {
    const isSuperAdmin = user.roleName === RoleNames.SUPER_ADMIN;
    this.getScopeFilter(user);

    const queryBuilder = this.solutionsRepository
      .createQueryBuilder('solution')
      .innerJoin('solution.branch', 'branch')
      .select('branch.name', 'branchName')
      .addSelect('COUNT(solution.id)', 'testsCompletedCount')
      // ⭐️ ВАЖНО: Делим балл на 5.0, чтобы получить шкалу от 0 до 5
      // Если нужна просто средняя сумма баллов (например 23.5), уберите "/ 5.0"
      .addSelect('AVG(solution.score / 5.0)', 'averageScore')
      .where('solution.status = :status', { status: 'completed' });

    if (!isSuperAdmin) {
      queryBuilder.andWhere('solution.branchId = :branchId', {
        branchId: user.branchId,
      });
    }

    if (filters.startDate) {
      queryBuilder.andWhere('solution.completedAt >= :startDate', {
        startDate: new Date(filters.startDate),
      });
    }
    if (filters.endDate) {
      queryBuilder.andWhere('solution.completedAt <= :endDate', {
        endDate: new Date(filters.endDate),
      });
    }

    queryBuilder.groupBy('branch.name');
    const branchStats = await queryBuilder.getRawMany();

    // Расчет общего среднего
    const overallAvg = await this.calculateOverallAverage(user, filters);

    return {
      overallAverageScore: overallAvg.toFixed(2),
      branchStats: branchStats.map((r) => ({
        branchName: r.branchName,
        testsCompletedCount: parseInt(r.testsCompletedCount),
        averageScore: parseFloat(r.averageScore).toFixed(2),
      })),
    };
  }

  // ----------------------------------------------------
  // 5. СТАТИСТИКА ПО ОТДЕЛАМ + AI (С 5-БАЛЛЬНОЙ ШКАЛОЙ)
  // ----------------------------------------------------
  async getDepartmentStats(
    user: UserTokenPayload,
    filters: ReportQueryFilters,
  ) {
    const scope = this.getScopeFilter(user);

    // 1. Агрегация по отделам
    let queryBuilder = this.solutionsRepository
      .createQueryBuilder('solution')
      .select('solution.departmentName', 'departmentName')
      // ⭐️ ВАЖНО: Делим балл на 5.0
      .addSelect('AVG(solution.score / 5.0)', 'averageScore')
      .addSelect('COUNT(solution.id)', 'testsCompletedCount')
      .where('solution.status = :status', { status: 'completed' });

    if (scope.branchId) {
      queryBuilder.andWhere('solution.branchId = :branchId', {
        branchId: scope.branchId,
      });
    }

    if (filters.startDate) {
      queryBuilder.andWhere('solution.completedAt >= :startDate', {
        startDate: new Date(filters.startDate),
      });
    }
    if (filters.endDate) {
      queryBuilder.andWhere('solution.completedAt <= :endDate', {
        endDate: new Date(filters.endDate),
      });
    }

    queryBuilder.groupBy('solution.departmentName');
    const departmentStats = await queryBuilder.getRawMany();

    // 2. Расчет общего среднего
    const overallAvg = await this.calculateOverallAverage(user, filters);

    // 3. Поиск частых ошибок
    const frequentErrors = await this.getMostFrequentIncorrectAnswers(
      scope.branchId,
      filters.startDate,
      filters.endDate,
    );

    // 4. AI Рекомендации
    const aiRecommendations =
      await this.getOrGenerateAdminRecommendations(frequentErrors);

    return {
      overallAverageScore: overallAvg.toFixed(2),
      scope: scope.branchId ? `Branch ID: ${scope.branchId}` : 'Global',
      departmentStats: departmentStats.map((stat) => ({
        ...stat,
        averageScore: parseFloat(stat.averageScore).toFixed(2),
      })),
      frequentErrors: frequentErrors,
      adminRecommendations: aiRecommendations,
    };
  }

  // ----------------------------------------------------
  // 6. HELPER: Расчет Общего Среднего Балла (5-балльная шкала)
  // ----------------------------------------------------
  private async calculateOverallAverage(
    user: UserTokenPayload,
    filters: ReportQueryFilters,
  ): Promise<number> {
    const isSuperAdmin = user.roleName === RoleNames.SUPER_ADMIN;

    const overallAvgResult = this.solutionsRepository
      .createQueryBuilder('solution')
      // ⭐️ ВАЖНО: Делим балл на 5.0
      .select('AVG(solution.score / 5.0)', 'overallAverageScore')
      .where('solution.status = :status', { status: 'completed' });

    if (!isSuperAdmin) {
      overallAvgResult.andWhere('solution.branchId = :branchId', {
        branchId: user.branchId,
      });
    }

    if (filters.startDate) {
      overallAvgResult.andWhere('solution.completedAt >= :startDate', {
        startDate: new Date(filters.startDate),
      });
    }
    if (filters.endDate) {
      overallAvgResult.andWhere('solution.completedAt <= :endDate', {
        endDate: new Date(filters.endDate),
      });
    }

    const result = await overallAvgResult.getRawOne();
    const rawAvg = result?.overallAverageScore || '0';
    return parseFloat(rawAvg);
  }

  // ----------------------------------------------------
  // 7. HELPER: Поиск частых ошибок (SQL)
  // ----------------------------------------------------
  private async getMostFrequentIncorrectAnswers(
    branchId?: number,
    startDate?: string,
    endDate?: string,
  ): Promise<FrequentError[]> {
    let query = this.answersRepository
      .createQueryBuilder('answer')
      .innerJoin('answer.question', 'question')
      .innerJoin('answer.solution', 'solution')
      .select('question.text', 'questionText')
      .addSelect('COUNT(answer.id)', 'incorrectCount')
      .where('answer.isCorrect = :isCorrect', { isCorrect: false })
      .andWhere('solution.status = :status', { status: 'completed' });

    if (branchId) {
      query.andWhere('solution.branchId = :branchId', { branchId });
    }

    if (startDate) {
      query.andWhere('solution.completedAt >= :startDate', {
        startDate: new Date(startDate),
      });
    }
    if (endDate) {
      query.andWhere('solution.completedAt <= :endDate', {
        endDate: new Date(endDate),
      });
    }

    query
      .groupBy('question.text')
      .orderBy('"incorrectCount"', 'DESC')
      .limit(5);

    const rawResults = await query.getRawMany();

    return rawResults.map((res) => ({
      questionText: res.questionText,
      incorrectCount: parseInt(res.incorrectCount, 10),
    }));
  }

  // ----------------------------------------------------
  // 8. AI-ГЕНЕРАТОР (КЭШИРОВАНИЕ + ЗАПРОС)
  // ----------------------------------------------------
  private generateCacheKey(errors: FrequentError[]): string {
    return JSON.stringify(
      errors.map((e) => [e.questionText, e.incorrectCount]),
    );
  }

  private async getOrGenerateAdminRecommendations(
    frequentErrors: FrequentError[],
  ): Promise<string> {
    if (frequentErrors.length === 0) {
      return 'Нет данных об ошибках для анализа. Все отлично, или мало пройденных тестов.';
    }

    const currentKey = this.generateCacheKey(frequentErrors);
    const now = Date.now();
    const expiryTime = this.CACHE_TTL_HOURS * 60 * 60 * 1000;

    // Проверка кэша
    if (
      this.recommendationCache &&
      this.recommendationCache.key === currentKey &&
      now - this.recommendationCache.timestamp < expiryTime
    ) {
      this.logger.log('Returning AI recommendations from cache.');
      return this.recommendationCache.recommendations;
    }

    // Генерация новых
    const recommendations =
      await this.generateAdminRecommendations(frequentErrors);

    if (recommendations && !recommendations.startsWith('Ошибка подключения')) {
      this.recommendationCache = {
        key: currentKey,
        recommendations: recommendations,
        timestamp: now,
      };
    }

    return recommendations;
  }

  private async generateAdminRecommendations(
    frequentErrors: FrequentError[],
  ): Promise<string> {
    const errorList = frequentErrors
      .map(
        (err) =>
          `Вопрос: "${err.questionText}" - Неправильных ответов: ${err.incorrectCount}`,
      )
      .join('\n');

    const prompt = `Система тестирования Кайдзен выявила следующие топ-5 вопросов с наибольшим количеством неправильных ответов:\n\n${errorList}\n\nНа основе этих данных, пожалуйста, сгенерируйте краткие (3-4 пункта) рекомендации для менеджера/администратора. Рекомендации должны касаться процессов Кайдзен, требующих немедленного улучшения, или проблем с ясностью вопросов.`;

    try {
      const response = await openai.chat.completions.create({
        model: 'gpt-3.5-turbo',
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 500,
      });

      return (
        response.choices[0].message.content ||
        'Не удалось сгенерировать рекомендации.'
      );
    } catch (e) {
      this.logger.error(
        'OpenAI API Failure: Server will proceed without AI data.',
        e,
      );
      return 'Ошибка подключения к AI-аналитике. Проверьте ключ API и сетевое соединение.';
    }
  }
}