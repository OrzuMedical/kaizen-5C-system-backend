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
import { openai } from '@/config/openai.config';

// --- ИНТЕРФЕЙСЫ ---

interface UserTokenPayload {
  id: number;
  roleName: string;
  branchId: number | null;
  departmentName?: string;
}

interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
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
    private dataSource: DataSource,
  ) {}

  // ----------------------------------------------------
  // 1. НАЧАЛО ПОПЫТКИ (START ATTEMPT)
  // ----------------------------------------------------
  async startAttempt(data: StartAttemptData): Promise<Solution> {
    const test = await this.testsService.findOneForAttempt(data.testId, {
      id: data.userId,
      roleName: RoleNames.USER,
      branchId: data.branchId,
      departmentName: data.departmentName,
    });

    const activeSolution = await this.solutionsRepository.findOne({
      where: {
        userId: data.userId,
        testId: data.testId,
        departmentName: data.departmentName,
        status: 'in_progress',
      },
    });

    if (activeSolution) {
      return activeSolution;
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
    const solution = await this.solutionsRepository.findOne({
      where: {
        id: data.solutionId,
        userId: data.userId,
        departmentName: data.departmentName,
        status: 'in_progress',
      },
      relations: ['test'],
    });

    if (!solution) {
      throw new BadRequestException(
        'Активное решение не найдено или принадлежит другому пользователю.',
      );
    }

    const originalTest = await this.testsService.findOneForAttempt(
      solution.testId,
      {
        id: data.userId,
        roleName: RoleNames.USER,
        branchId: solution.branchId,
        departmentName: data.departmentName,
      },
    );

    if (!originalTest) {
      throw new InternalServerErrorException(
        'Структура оригинального теста не найдена.',
      );
    }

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

      newAnswersData.push({
        solution: { id: solution.id } as Solution,
        questionId: originalQuestion.id,
        selectedAnswerIds: userAnswer.selectedAnswerIds,
        userAnswerText: userAnswer.userAnswerText,
        isCorrect: isCorrect,
        pointsEarned: pointsEarned,
      });
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      await queryRunner.manager.delete(SolutionAnswer, {
        solution: { id: solution.id },
      });

      if (newAnswersData.length > 0) {
        await queryRunner.manager.insert(SolutionAnswer, newAnswersData);
      }

      solution.score = totalScore;
      solution.completedAt = new Date();
      solution.status = 'completed';

      const finalSolution = await queryRunner.manager.save(Solution, solution);
      await queryRunner.commitTransaction();
      return finalSolution;
    } catch (err) {
      console.error('TRANSACTION ERROR IN SUBMIT:', err);
      await queryRunner.rollbackTransaction();
      throw new InternalServerErrorException(
        `Ошибка при сохранении ответов: ${err.message}`,
      );
    } finally {
      await queryRunner.release();
    }
  }

  // ----------------------------------------------------
  // 3. ПОЛУЧЕНИЕ ДАННЫХ (GET) И СВЯЗИ ДЛЯ ИИ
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
        'answers.question.answers',
        'answers.question.group', // ⭐️ ИСПРАВЛЕНИЕ ЗДЕСЬ: Добавили загрузку группы для ИИ!
      ],
    });

    if (!solution) {
      throw new NotFoundException('Решение не найдено или у вас нет доступа.');
    }
    return solution;
  }

  // ----------------------------------------------------
  // 4. ИНТЕЛЛЕКТУАЛЬНЫЙ АНАЛИЗ (JSON) И ЧАТ
  // ----------------------------------------------------
  async getAiRecommendation(
    id: number,
    user: UserTokenPayload,
  ): Promise<{ recommendation: string }> {
    const solution = await this.getSolutionById(id, user);
    const recommendation = await this.generate5SRecommendation(solution);
    return { recommendation: JSON.stringify(recommendation) }; 
  }

  private async generate5SRecommendation(solution: Solution): Promise<any> {
    const steps = {
      '1С-Сортировка': { score: 0, total: 0, issues: [] },
      '2С-Соблюдение порядка': { score: 0, total: 0, issues: [] },
      '3С-Соблюдение чистоты': { score: 0, total: 0, issues: [] },
      '4С-Стандартизация': { score: 0, total: 0, issues: [] },
      '5С-Совершенствование': { score: 0, total: 0, issues: [] },
    };

    solution.answers.forEach((ans) => {
      // Ищем совпадение названия группы, чтобы ИИ раскидал их по полочкам
      const groupName = ans.question?.group?.name;
      
      let matchedKey = "";
      for (const key in steps) {
        if (groupName && groupName.includes(key.split('-')[0])) {
          matchedKey = key;
          break;
        }
      }

      // Если группа не найдена по точному имени, кидаем в "Общее" или пропускаем
      const targetKey = matchedKey || groupName || 'Общее';

      if (!steps[targetKey]) {
        steps[targetKey] = { score: 0, total: 0, issues: [] };
      }

      steps[targetKey].total += 1;
      if (ans.isCorrect) {
        steps[targetKey].score += 1;
      } else {
        steps[targetKey].issues.push(ans.question.text);
      }
    });

    const auditDataSummary = Object.entries(steps)
      .map(([name, data]) => `${name}: ${data.score} из ${data.total}. Ошибки: ${data.issues.length ? data.issues.join('; ') : 'нет'}`)
      .join('\n');

    const prompt = `
      Ты — строгий эксперт по системе 5С и Kaizen. Проанализируй аудит "${solution.departmentName}".
      отвечай на узбекистанском языке. Учитывай, что это реальный аудит, и твоя задача — помочь улучшить ситуацию, а не просто похвалить или критиковать. Будь конкретным и конструктивным.
      
      ДАННЫЕ АУДИТА:
      Итоговый балл: ${solution.score} из ${solution.totalPointsPossible}.
      
      Разбивка по этапам 5С:
      ${auditDataSummary}

      ТВОЯ ЗАДАЧА:
      Напиши подробный отчет. Укажи на конкретные проблемы из списка "Ошибки". 
      
      ВЕРНИ ОТВЕТ СТРОГО В ФОРМАТЕ JSON:
      {
        "analysis": "краткий и строгий текст анализа с перечислением главных проблем",
        "level": "Высокий/Стабильный/Развивающийся/Критический",
        "action_plan": [
          {"issue": "Конкретная Проблема", "cause": "Коренная Причина (5 Почему)", "action": "Действие для исправления", "deadline": "Срок (дни)", "owner": "Кто отвечает"}
        ],
        "management_decision": "Одно системное решение для руководства"
      }
    `;

    try {
      const response = await openai.chat.completions.create({
        model: 'gpt-4o',
        messages: [
          { role: 'system', content: 'Вы строгий аудитор Kaizen. Ваш ответ должен быть только валидным JSON.' },
          { role: 'user', content: prompt },
        ],
        response_format: { type: "json_object" }, 
        temperature: 0.3,
      });

      return JSON.parse(response.choices[0].message.content || "{}");
    } catch (e) {
      console.error('AI Error', e);
      return { error: 'Ошибка анализа' };
    }
  }

  async chatWithAi(
    id: number,
    user: UserTokenPayload,
    messages: ChatMessage[],
  ): Promise<{ content: string }> {
    const solution = await this.getSolutionById(id, user);

    const systemContext = `
    Ты — эксперт по 5С и Kaizen. Ты ведешь диалог о результатах аудита. отвечай только на узбекистанском языке.
    Департамент: ${solution.departmentName}. 
    Результат: ${solution.score} из ${solution.totalPointsPossible}.
    
    Детализация вопросов, на которые ответили неправильно (0 баллов):
    ${solution.answers.filter(a => !a.isCorrect).map((a, i) => `${i+1}. ${a.question.text}`).join('\n')}
    
    Отвечай кратко, профессионально и по делу. Предлагай решения. Используй Markdown для таблиц.
    `;

    try {
      const response = await openai.chat.completions.create({
        model: 'gpt-4o',
        messages: [
          { role: 'system', content: systemContext },
          ...messages,
        ],
        temperature: 0.5,
      });

      return { content: response.choices[0].message.content || '' };
    } catch (e) {
      throw new InternalServerErrorException('Ошибка чата ИИ');
    }
  }

  // ----------------------------------------------------
  // 5. ОТЧЕТЫ И УДАЛЕНИЕ
  // ----------------------------------------------------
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
