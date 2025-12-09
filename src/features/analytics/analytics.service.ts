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
import { ReportQueryFilters } from './analytics.controller';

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

// Тип для решения с группами (внутренний)
export interface SolutionWithGroups {
  id: number;
  departmentName: string;
  score: number;
  totalPointsPossible: number;
  completedAt: Date | null;
  groupAverages: Record<string, number>;
  userName: string; // <--- 1. ДОБАВИЛИ ПОЛЕ
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  // Кэш AI рекомендаций
  private recommendationCache: CacheItem | null = null;
  private readonly CACHE_TTL_HOURS = 24;

  constructor(
    @InjectRepository(Solution)
    private readonly solutionsRepository: Repository<Solution>,

    @InjectRepository(SolutionAnswer)
    private readonly answersRepository: Repository<SolutionAnswer>,
  ) {}

  // =================================================================
  // 1. HELPER: Определение области видимости (Scope)
  // =================================================================
  private getScopeFilter(user: UserTokenPayload): ReportScope {
    if (user.roleName === RoleNames.SUPER_ADMIN) return {};
    if (!user.branchId) {
      throw new UnauthorizedException('Пользователь не привязан к филиалу.');
    }
    return { branchId: user.branchId };
  }

  // =================================================================
  // 2. MAIN: ПОЛНЫЙ ОТЧЕТ ПО ОТДЕЛЕНИЯМ (ДЛЯ FRONTEND)
  // =================================================================
  async getFullDepartmentReport(filters: ReportQueryFilters) {
    const { branchId, startDate, endDate } = filters;

    // 1. Получаем данные
    const solutions = await this.getLastDepartmentResults(
      branchId,
      startDate,
      endDate,
    );

    // 2. Преобразуем данные под формат таблицы Frontend
    const departmentStats = solutions.map((s) => ({
      departmentName: s.departmentName,
      testsCompletedCount: 1,
      averageScore: Number(((s.score / s.totalPointsPossible) * 5).toFixed(1)),
      groupAverages: s.groupAverages,
      // --- 3. ДОБАВЛЯЕМ НОВЫЕ ПОЛЯ В ОТВЕТ ---
      lastTestDate: s.completedAt, // Дата последнего теста
      lastUserName: s.userName, // Имя сотрудника
    }));

    // 3. Считаем общий средний балл
    const overallAverageScore = departmentStats.length
      ? departmentStats.reduce((acc, curr) => acc + curr.averageScore, 0) /
        departmentStats.length
      : 0;

    // 4. Получаем Топ Ошибок
    const frequentErrors = await this.getMostFrequentIncorrectAnswers(
      branchId,
      startDate,
      endDate,
    );

    // 5. Генерируем рекомендации AI
    const adminRecommendations =
      await this.getOrGenerateAdminRecommendations(frequentErrors);

    // 6. Возвращаем итоговый объект
    return {
      scope: branchId ? `Филиал #${branchId}` : 'Все филиалы',
      overallAverageScore: Number(overallAverageScore.toFixed(1)),
      departmentStats,
      frequentErrors,
      adminRecommendations,
    };
  }

  // =================================================================
  // 3. ОТЧЕТ ПО ФИЛИАЛАМ
  // =================================================================
  async getBranchReport(filters: ReportQueryFilters) {
    const { startDate, endDate, branchId } = filters;

    const qb = this.solutionsRepository
      .createQueryBuilder('solution')
      .leftJoin('solution.branch', 'branch')
      .select('branch.name', 'branchName')
      .addSelect('COUNT(solution.id)', 'testsCount')
      .addSelect(
        'AVG(solution.score * 5.0 / solution.totalPointsPossible)',
        'avgScore',
      )
      .where('solution.status = :status', { status: 'completed' });

    if (branchId) {
      qb.andWhere('solution.branchId = :branchId', { branchId });
    }
    if (startDate) {
      qb.andWhere('solution.completedAt >= :startDate', {
        startDate: new Date(startDate),
      });
    }
    if (endDate) {
      qb.andWhere('solution.completedAt <= :endDate', {
        endDate: new Date(endDate),
      });
    }

    qb.groupBy('branch.name');

    const rawResults = await qb.getRawMany();

    const branchStats = rawResults.map((r) => ({
      branchName: r.branchName || 'Без филиала',
      testsCompletedCount: Number(r.testsCount),
      averageScore: Number(parseFloat(r.avgScore).toFixed(1)),
    }));

    const overallAverageScore = branchStats.length
      ? branchStats.reduce((acc, item) => acc + item.averageScore, 0) /
        branchStats.length
      : 0;

    return {
      overallAverageScore: Number(overallAverageScore.toFixed(1)),
      branchStats,
    };
  }

  // =================================================================
  // 4. СТАРЫЙ МЕТОД: ПОЛУЧЕНИЕ ПОСЛЕДНИХ РЕЗУЛЬТАТОВ
  // =================================================================
  async getLastDepartmentResults(
    branchId?: number,
    startDate?: string,
    endDate?: string,
  ): Promise<SolutionWithGroups[]> {
    const qb = this.solutionsRepository
      .createQueryBuilder('solution')
      .leftJoinAndSelect('solution.user', 'user') // Мы джойним юзера, значит данные есть
      .leftJoinAndSelect('solution.test', 'test')
      .where('solution.status = :status', { status: 'completed' });

    if (branchId) qb.andWhere('solution.branchId = :branchId', { branchId });
    if (startDate)
      qb.andWhere('solution.completedAt >= :startDate', {
        startDate: new Date(startDate),
      });
    if (endDate)
      qb.andWhere('solution.completedAt <= :endDate', {
        endDate: new Date(endDate),
      });

    qb.andWhere(`
      (solution.departmentName, solution.completedAt) IN (
        SELECT s2."departmentName", MAX(s2."completedAt")
        FROM "solutions" s2
        WHERE s2."status" = 'completed'
        ${branchId ? `AND s2."branchId" = ${branchId}` : ''}
        GROUP BY s2."departmentName"
      )
    `);

    qb.orderBy('solution.departmentName', 'ASC');

    const solutionsRaw = await qb.getMany();
    const results: SolutionWithGroups[] = [];

    for (const sol of solutionsRaw) {
      const answers = await this.answersRepository.find({
        where: { solution: { id: sol.id } },
        relations: ['question', 'question.group'],
      });

      const groupTotals: Record<string, { earned: number; possible: number }> =
        {};

      for (const a of answers) {
        const g = a.question?.group?.name || 'Общие';
        if (!groupTotals[g]) groupTotals[g] = { earned: 0, possible: 0 };
        groupTotals[g].earned += a.pointsEarned;
        groupTotals[g].possible += a.question?.points || 0;
      }

      const groupAverages: Record<string, number> = {};
      for (const g of Object.keys(groupTotals)) {
        groupAverages[g] =
          groupTotals[g].possible > 0
            ? Number(
                ((groupTotals[g].earned / groupTotals[g].possible) * 5).toFixed(
                  1,
                ),
              )
            : 0;
      }

      // --- 2. ФОРМИРУЕМ ИМЯ ПОЛЬЗОВАТЕЛЯ ---
      // Предполагаем, что у User есть поля firstName/lastName.
      // Адаптируйте под вашу сущность User.
      const userName = sol.user
        ? `${sol.user.firstName || ''} ${sol.user.login || ''}`.trim() ||
          `User #${sol.user.id}`
        : 'Неизвестный';

      results.push({
        id: sol.id,
        departmentName: sol.departmentName,
        score: sol.score,
        totalPointsPossible: sol.totalPointsPossible,
        completedAt: sol.completedAt,
        groupAverages,
        userName, // Добавляем имя
      });
    }

    return results;
  }

  // =================================================================
  // 5. ПРОСМОТР СПИСКА РЕШЕНИЙ ЮЗЕРА
  // =================================================================
  async getAllSolutionsByUserId(
    targetUserId: number,
    requestingUser: UserTokenPayload,
  ) {
    const isSuperAdmin = requestingUser.roleName === RoleNames.SUPER_ADMIN;
    const isAdmin = requestingUser.roleName === RoleNames.ADMIN || isSuperAdmin;

    const where: any = { userId: targetUserId, status: 'completed' };

    if (!isAdmin && targetUserId !== requestingUser.id) {
      throw new UnauthorizedException(
        'Недостаточно прав для просмотра чужих результатов.',
      );
    }
    if (isAdmin && requestingUser.branchId) {
      where.branchId = requestingUser.branchId;
    }

    const solutions = await this.solutionsRepository.find({
      where,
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
        `Для пользователя ID ${targetUserId} нет завершённых тестов.`,
      );
    }

    return solutions.map((s) => ({
      id: s.id,
      testTitle: s.test.title,
      score: s.score,
      totalPointsPossible: s.totalPointsPossible,
      departmentName: s.departmentName,
      branchName: s.branch?.name || 'Global',
      completedAt: s.completedAt,
    }));
  }

  // =================================================================
  // 6. ДЕТАЛИ ОДНОГО ТЕСТА
  // =================================================================
  async getUserTestStats(solutionId: number, user: UserTokenPayload) {
    const scope = this.getScopeFilter(user);
    const where: any = { id: solutionId };
    if (scope.branchId) where.branchId = scope.branchId;
    if (user.roleName !== RoleNames.SUPER_ADMIN) where.userId = user.id;

    const solution = await this.solutionsRepository.findOne({
      where,
      relations: ['test', 'user', 'answers', 'answers.question'],
    });

    if (!solution) throw new NotFoundException('Решение не найдено.');

    const questionStats = solution.answers.map((answer) => ({
      questionText: answer.question?.text || 'Вопрос не найден',
      pointsPossible: answer.question?.points || 0,
      pointsEarned: answer.pointsEarned,
      isCorrect: answer.isCorrect,
      userAnswers: answer.selectedAnswerIds,
    }));

    return {
      solutionId: solution.id,
      testTitle: solution.test.title,
      score: solution.score,
      totalPointsPossible: solution.totalPointsPossible,
      completionDate: solution.completedAt,
      answers: questionStats,
    };
  }

  // =================================================================
  // 7. PRIVATE: ПОЛУЧЕНИЕ ТОП ОШИБОК
  // =================================================================
  private async getMostFrequentIncorrectAnswers(
    branchId?: number,
    startDate?: string,
    endDate?: string,
  ): Promise<FrequentError[]> {
    const query = this.answersRepository
      .createQueryBuilder('answer')
      .innerJoin('answer.question', 'question')
      .innerJoin('answer.solution', 'solution')
      .select('question.text', 'questionText')
      .addSelect('COUNT(answer.id)', 'incorrectCount')
      .where('answer.isCorrect = :isCorrect', { isCorrect: false })
      .andWhere('solution.status = :status', { status: 'completed' });

    if (branchId) query.andWhere('solution.branchId = :branchId', { branchId });
    if (startDate)
      query.andWhere('solution.completedAt >= :startDate', {
        startDate: new Date(startDate),
      });
    if (endDate)
      query.andWhere('solution.completedAt <= :endDate', {
        endDate: new Date(endDate),
      });

    query.groupBy('question.text').orderBy('"incorrectCount"', 'DESC').limit(5);

    const raw = await query.getRawMany();

    return raw.map((r) => ({
      questionText: r.questionText,
      incorrectCount: Number(r.incorrectCount),
    }));
  }

  // =================================================================
  // 8. PRIVATE: AI РЕКОМЕНДАЦИИ
  // =================================================================
  private generateCacheKey(errors: FrequentError[]): string {
    return JSON.stringify(errors);
  }

  private async getOrGenerateAdminRecommendations(
    frequentErrors: FrequentError[],
  ): Promise<string> {
    if (frequentErrors.length === 0)
      return 'Нет данных об ошибках. Все показатели в норме.';

    const key = this.generateCacheKey(frequentErrors);
    const now = Date.now();
    const ttl = this.CACHE_TTL_HOURS * 60 * 60 * 1000;

    if (
      this.recommendationCache &&
      this.recommendationCache.key === key &&
      now - this.recommendationCache.timestamp < ttl
    ) {
      this.logger.log('Returning AI recommendations from cache.');
      return this.recommendationCache.recommendations;
    }

    const result = await this.generateAdminRecommendations(frequentErrors);

    this.recommendationCache = {
      key,
      recommendations: result,
      timestamp: now,
    };

    return result;
  }

  private async generateAdminRecommendations(
    frequentErrors: FrequentError[],
  ): Promise<string> {
    const list = frequentErrors
      .map((e) => `Вопрос: "${e.questionText}" — ошибок: ${e.incorrectCount}`)
      .join('\n');

    const prompt = `
      Ты аналитик обучения персонала. Вот топ частых ошибок сотрудников в тестах:
      ${list}
      
      Сгенерируй 3 конкретные рекомендации для руководителя филиала.
    `;

    try {
      const response = await openai.chat.completions.create({
        model: 'gpt-3.5-turbo',
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 500,
      });

      return (
        response.choices[0].message.content ??
        'AI не смог сгенерировать рекомендации.'
      );
    } catch (e) {
      this.logger.error('OpenAI error', e);
      return 'В данный момент рекомендации AI недоступны.';
    }
  }
}
