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

export interface SolutionWithGroups {
  id: number;
  departmentName: string;
  score: number;
  totalPointsPossible: number;
  completedAt: Date | null;
  groupAverages: Record<string, number>;
  userName: string;
  branchId: number | null;
  branchName: string;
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
  // 1. HELPER: Определение области видимости
  // =================================================================
  private getScopeFilter(user: UserTokenPayload): ReportScope {
    if (user.roleName === RoleNames.SUPER_ADMIN) return {};
    if (!user.branchId) {
      throw new UnauthorizedException('Пользователь не привязан к филиалу.');
    }
    return { branchId: user.branchId };
  }

  // =================================================================
  // 2. HELPER: Нормализация дат (Исправление проблемы фильтрации)
  // =================================================================
  private getEndOfDay(dateStr: string): Date {
    const date = new Date(dateStr);
    date.setHours(23, 59, 59, 999);
    return date;
  }

  private getStartOfDay(dateStr: string): Date {
    const date = new Date(dateStr);
    date.setHours(0, 0, 0, 0);
    return date;
  }

  // =================================================================
  // 3. MAIN: ПОЛНЫЙ ОТЧЕТ ПО ОТДЕЛЕНИЯМ
  // =================================================================
  async getFullDepartmentReport(filters: ReportQueryFilters) {
    const { branchId, startDate, endDate } = filters;

    const solutions = await this.getLastDepartmentResults(
      branchId,
      startDate,
      endDate,
    );

    const departmentStats = solutions.map((s) => ({
      departmentName: s.departmentName,
      testsCompletedCount: 1,
      averageScore: Number(((s.score / s.totalPointsPossible) * 5).toFixed(1)),
      groupAverages: s.groupAverages,
      lastTestDate: s.completedAt,
      lastUserName: s.userName,
    }));

    const overallAverageScore = departmentStats.length
      ? departmentStats.reduce((acc, curr) => acc + curr.averageScore, 0) /
        departmentStats.length
      : 0;

    const frequentErrors = await this.getMostFrequentIncorrectAnswers(
      branchId,
      startDate,
      endDate,
    );

    const adminRecommendations =
      await this.getOrGenerateAdminRecommendations(frequentErrors);

    return {
      scope: branchId ? `Филиал #${branchId}` : 'Все филиалы',
      overallAverageScore: Number(overallAverageScore.toFixed(1)),
      departmentStats,
      frequentErrors,
      adminRecommendations,
    };
  }

  // =================================================================
  // 4. ОТЧЕТ ПО ФИЛИАЛАМ
  // =================================================================
  async getBranchReport(filters: ReportQueryFilters) {
    const { branchId, startDate, endDate } = filters;

    const latestDepartmentResults = await this.getLastDepartmentResults(
      branchId,
      startDate,
      endDate,
    );

    const branchAggregation = new Map<
      number,
      {
        branchName: string;
        totalScore: number;
        totalPossible: number;
        testsCount: number;
        groupScores: Record<string, { totalScore: number; count: number }>;
      }
    >();

    for (const result of latestDepartmentResults) {
      const key = result.branchId || 0;
      let branchData = branchAggregation.get(key);

      if (!branchData) {
        branchData = {
          branchName: result.branchName,
          totalScore: 0,
          totalPossible: 0,
          testsCount: 0,
          groupScores: {},
        };
        branchAggregation.set(key, branchData);
      }

      branchData.totalScore += result.score;
      branchData.totalPossible += result.totalPointsPossible;
      branchData.testsCount += 1;

      for (const groupName of Object.keys(result.groupAverages)) {
        const groupAverage5 = result.groupAverages[groupName];
        if (!branchData.groupScores[groupName]) {
          branchData.groupScores[groupName] = { totalScore: 0, count: 0 };
        }
        branchData.groupScores[groupName].totalScore += groupAverage5;
        branchData.groupScores[groupName].count += 1;
      }
    }

    const branchStats = Array.from(branchAggregation.entries()).map(
      ([id, data]) => {
        const groupAverages: Record<string, number> = {};
        for (const [groupName, scores] of Object.entries(data.groupScores)) {
          groupAverages[groupName] = Number(
            (scores.totalScore / scores.count).toFixed(1),
          );
        }

        const overallScore =
          data.totalPossible > 0
            ? (data.totalScore * 5.0) / data.totalPossible
            : 0;

        return {
          branchId: id,
          branchName: data.branchName,
          testsCompletedCount: data.testsCount,
          averageScore: Number(overallScore.toFixed(1)),
          groupAverages: groupAverages,
        };
      },
    );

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
  // 5. МЕТОД: ПОЛУЧЕНИЕ ПОСЛЕДНИХ РЕЗУЛЬТАТОВ (С ФИКСОМ ДАТ)
  // =================================================================
  async getLastDepartmentResults(
    branchId?: number,
    startDate?: string,
    endDate?: string,
  ): Promise<SolutionWithGroups[]> {
    const qb = this.solutionsRepository
      .createQueryBuilder('solution')
      .leftJoinAndSelect('solution.user', 'user')
      .leftJoinAndSelect('solution.test', 'test')
      .leftJoinAndSelect('solution.branch', 'branch')
      .where('solution.status = :status', { status: 'completed' });

    const params: any = { status: 'completed' };

    // --- ФИЛЬТРЫ ---
    if (branchId) {
      qb.andWhere('solution.branchId = :branchId', { branchId });
      params.branchId = branchId;
    }
    if (startDate) {
      const start = this.getStartOfDay(startDate);
      qb.andWhere('solution.completedAt >= :startDate', { startDate: start });
      params.startDate = start;
    }
    if (endDate) {
      const end = this.getEndOfDay(endDate);
      qb.andWhere('solution.completedAt <= :endDate', { endDate: end });
      params.endDate = end;
    }

    // --- ⭐️ ГЛАВНОЕ ИСПРАВЛЕНИЕ ЗДЕСЬ ---
    // Теперь мы группируем не только по имени отдела, но и по ID филиала.
    // Это позволяет отделам с одинаковыми именами (напр. "Registratura") 
    // существовать в отчете параллельно для разных филиалов.
    
    let subQuery = `
      SELECT s2."departmentName", s2."branchId", MAX(s2."completedAt")
      FROM "solutions" s2
      WHERE s2."status" = 'completed'
    `;

    if (branchId) subQuery += ` AND s2."branchId" = :branchId`;
    if (startDate) subQuery += ` AND s2."completedAt" >= :startDate`;
    if (endDate) subQuery += ` AND s2."completedAt" <= :endDate`;

    // Группируем по Имени И Филиалу
    subQuery += ` GROUP BY s2."departmentName", s2."branchId"`;

    // Сравниваем кортеж (имя, филиал, дата)
    qb.andWhere(
      `(solution.departmentName, solution.branchId, solution.completedAt) IN (${subQuery})`,
      params
    );
    
    qb.orderBy('solution.departmentName', 'ASC');

    const solutionsRaw = await qb.getMany();
    const results: SolutionWithGroups[] = [];

    // ... (Дальше код обработки solutionsRaw остается без изменений) ...
    for (const sol of solutionsRaw) {
      // (Весь код цикла for остается таким же, как я присылал ранее)
      const answers = await this.answersRepository.find({
        where: { solution: { id: sol.id } },
        relations: ['question', 'question.group'],
      });

      const groupTotals: Record<string, { earned: number; possible: number }> = {};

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
            ? Number(((groupTotals[g].earned / groupTotals[g].possible) * 5).toFixed(1))
            : 0;
      }

      const userName = sol.user
        ? `${sol.user.firstName || ''} ${sol.user.login || ''}`.trim() || `User #${sol.user.id}`
        : 'Неизвестный';

      results.push({
        id: sol.id,
        departmentName: sol.departmentName,
        score: sol.score,
        totalPointsPossible: sol.totalPointsPossible,
        completedAt: sol.completedAt,
        groupAverages,
        userName,
        branchId: sol.branch?.id || null,
        branchName: sol.branch?.name || 'Global',
      });
    }

    return results;
  }

  // =================================================================
  // 6. ВСПОМОГАТЕЛЬНЫЕ МЕТОДЫ (GET, DETAILS)
  // =================================================================
  async getAllSolutionsByUserId(
    targetUserId: number,
    requestingUser: UserTokenPayload,
  ) {
    const isSuperAdmin = requestingUser.roleName === RoleNames.SUPER_ADMIN;
    const isAdmin = requestingUser.roleName === RoleNames.ADMIN || isSuperAdmin;
    const where: any = { userId: targetUserId, status: 'completed' };

    if (!isAdmin && targetUserId !== requestingUser.id) {
      throw new UnauthorizedException('Нет прав доступа.');
    }
    if (isAdmin && requestingUser.branchId) {
      where.branchId = requestingUser.branchId;
    }

    const solutions = await this.solutionsRepository.find({
      where,
      order: { completedAt: 'DESC' },
      relations: ['test', 'branch'],
      select: ['id', 'testId', 'userId', 'departmentName', 'score', 'totalPointsPossible', 'completedAt'],
    });

    if (solutions.length === 0 && !isAdmin) {
      throw new NotFoundException(`Нет завершённых тестов.`);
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

    const answers = solution.answers.map((answer) => ({
      questionText: answer.question?.text || 'Удаленный вопрос',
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
      answers,
    };
  }

  // =================================================================
  // 7. ЧАСТЫЕ ОШИБКИ (С ФИКСОМ ДАТ)
  // =================================================================
  // =================================================================
  // 7. ЧАСТЫЕ ОШИБКИ (ИСПРАВЛЕНО: ТОЛЬКО ПО ПОСЛЕДНИМ ТЕСТАМ)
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

    // Параметры для фильтрации
    const params: any = { status: 'completed' };

    if (branchId) {
      query.andWhere('solution.branchId = :branchId', { branchId });
      params.branchId = branchId;
    }
    
    // Даты для фильтрации самого solution (если нужно ограничить период поиска "последнего" теста)
    if (startDate) {
      const start = this.getStartOfDay(startDate);
      query.andWhere('solution.completedAt >= :startDate', { startDate: start });
      params.startDate = start;
    }
    if (endDate) {
      const end = this.getEndOfDay(endDate);
      query.andWhere('solution.completedAt <= :endDate', { endDate: end });
      params.endDate = end;
    }

    // --- ⭐️ ДОБАВЛЕН ФИЛЬТР: ТОЛЬКО ПОСЛЕДНИЕ ТЕСТЫ ---
    // Это гарантирует, что ошибки считаются только из тех тестов, которые попали в отчет
    let subQuery = `
      SELECT MAX(s2."completedAt")
      FROM "solutions" s2
      WHERE s2."status" = 'completed'
      AND s2."departmentName" = solution."departmentName" 
    `;

    if (branchId) subQuery += ` AND s2."branchId" = :branchId`;
    // Если важен период поиска "последнего теста":
    if (startDate) subQuery += ` AND s2."completedAt" >= :startDate`;
    if (endDate) subQuery += ` AND s2."completedAt" <= :endDate`;

    // Условие: дата завершения решения должна совпадать с максимальной датой для этого департамента
    query.andWhere(`solution.completedAt = (${subQuery})`, params);

    query.groupBy('question.text').orderBy('"incorrectCount"', 'DESC').limit(5);

    const raw = await query.getRawMany();

    return raw.map((r) => ({
      questionText: r.questionText,
      incorrectCount: Number(r.incorrectCount),
    }));
  }

  // =================================================================
  // 8. AI RECOMENDATIONS (DMAIC PROMPT)
  // =================================================================
  private generateCacheKey(errors: FrequentError[]): string {
    return JSON.stringify(errors);
  }

  private async getOrGenerateAdminRecommendations(
    frequentErrors: FrequentError[],
  ): Promise<string> {
    if (frequentErrors.length === 0)
      return 'Ошибок не выявлено. Отличная работа!';

    const key = this.generateCacheKey(frequentErrors);
    const now = Date.now();
    const ttl = this.CACHE_TTL_HOURS * 60 * 60 * 1000;

    if (
      this.recommendationCache &&
      this.recommendationCache.key === key &&
      now - this.recommendationCache.timestamp < ttl
    ) {
      this.logger.log('AI Cache HIT');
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
    if (frequentErrors.length === 0)
      return 'Ошибок не выявлено. Процессы работают стабильно согласно стандартам Kaizen.';

    const list = frequentErrors
      .map(
        (e, i) =>
          `${i + 1}. Вопрос: "${e.questionText}" — Неверных ответов: ${e.incorrectCount}`,
      )
      .join('\n');

    // Мы значительно усиливаем промпт, добавляя требования к методологии и примерам
    const prompt = `
      Роль: Ты — ведущий эксперт по внедрению Бережливого производства (LEAN) и философии Kaizen с 20-летним опытом аудита производственных и сервисных компаний.
      
      Контекст: Проведен аудит знаний сотрудников (тестирование). Выявлены системные пробелы в знаниях стандартов.
      
      Список самых частых ошибок (Топ-${frequentErrors.length}):
      ${list}
      
      Твоя задача: Подготовить стратегический отчет для директора филиала, используя методологию решения проблем.
      
      СТРУКТУРА ОТВЕТА (используй Markdown):

      1. Kaizen-диагноз (Анализ корневых причин)
      Проанализируй ошибки не как "плохую память сотрудников", а как сбой системы.
      - Какой принцип 5S или Kaizen нарушен? (Например: Сбой в "Seiso" (Уборка), отсутствие "Shitsuke" (Дисциплина), или наличие "Muda" (Потерь) в процессе обучения).
      - Используй метод "5 Почему" (5 Whys), чтобы выдвинуть гипотезу о глубинной причине этих ошибок.

      2. Исторический опыт и Бенчмаркинг
      Приведи **конкретный исторический пример** или кейс известной компании (Toyota, Honda, Boeing, Amazon), которая сталкивалась с похожей проблемой (игнорирование стандартов, безопасности или порядка).
      - В чем была их проблема?
      - Какое решение они внедрили? (Например: система "Андон", метод "Пока-йоке", "Кружки качества", визуализация).
      
      3. Решение (Improvement)
      Предложи 3 конкретных шага, основанных на философии непрерывного улучшения:
      1. **Визуальный менеджмент:** Как изменить среду (плакаты, разметка, тени инструментов), чтобы правильный ответ был очевиден на рабочем месте?
      2. **Обучение TWI (Training Within Industry):** Предложи создать "Урок по одной теме" (One Point Lesson) именно по этим ошибкам.
      3. **Gemba Walk:** Что именно руководитель должен проверить, выйдя на реальное рабочее место ("Гемба"), касательно этих вопросов?

      4. Контроль (PDCA)
      Как мы измерим успех через цикл Plan-Do-Check-Act?

      Важно: Тон должен быть строгим, профессиональным, но нацеленным на помощь людям, а не наказание (принцип "Respect for People").
    `;

    try {
      // Рекомендую увеличить max_tokens, так как ответ будет развернутым
      // Если есть доступ к GPT-4, лучше использовать его ('gpt-4' или 'gpt-4o'), 
      // так как GPT-3.5 может выдумывать исторические факты.
      const response = await openai.chat.completions.create({
        model: 'gpt-3.5-turbo', // Или 'gpt-4o' для максимального качества
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 1200, // Увеличили лимит, так как ответ будет длинным
        temperature: 0.5, // Снизили температуру для большей конкретики и меньшего "творчества"
      });

      return (
        response.choices[0].message.content ??
        'AI не смог сгенерировать рекомендации.'
      );
    } catch (e) {
      this.logger.error('OpenAI Error', e);
      return 'Сервис AI-аналитики временно недоступен.';
    }
  }
}