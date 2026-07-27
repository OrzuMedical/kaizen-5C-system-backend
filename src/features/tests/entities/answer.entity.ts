import { Entity, Column, ManyToOne, PrimaryColumn } from 'typeorm';
import { Question } from './question.entity';

@Entity('test_answers')
export class Answer {
  @PrimaryColumn({ type: 'varchar', length: 21 })
  id: string;

  @Column('text')
  text: string;

  @Column({ default: false })
  isCorrect: boolean;

  @Column({ default: true })
  isActive: boolean;

  @ManyToOne(() => Question, (question) => question.answers, {
    onDelete: 'CASCADE',
  })
  question: Question;
}
