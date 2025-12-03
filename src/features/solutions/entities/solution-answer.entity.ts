import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Solution } from './solution.entity';
import { Question } from '../../tests/entities/question.entity';

@Entity('solution_answers')
export class SolutionAnswer {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Solution, (solution) => solution.answers, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'solutionId' })
  solution: Solution;

  @Column({ type: 'varchar' })
  questionId: string; // ID вопроса (строка)

  @ManyToOne(() => Question)
  @JoinColumn({ name: 'questionId' })
  question: Question;

  @Column('simple-array', { nullable: true })
  selectedAnswerIds: string[] | null;

  @Column({ type: 'text', nullable: true })
  userAnswerText: string | null;

  @Column({ default: false })
  isCorrect: boolean;

  @Column({ type: 'int', default: 0 })
  pointsEarned: number;
}
