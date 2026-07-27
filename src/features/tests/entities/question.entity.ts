import {
  Entity,
  Column,
  ManyToOne,
  OneToMany,
  PrimaryColumn,
} from 'typeorm';
import { TestGroup } from './test-group.entity';
import { Answer } from './answer.entity';

@Entity('test_questions')
export class Question {
  @PrimaryColumn({ type: 'varchar', length: 21 })
  id: string;

  @Column('text')
  text: string;

  @Column({ type: 'varchar', length: 50 })
  type: string;

  @Column('integer')
  points: number;

  @Column({ default: true })
  isActive: boolean;

  @ManyToOne(() => TestGroup, (group) => group.questions, {
    onDelete: 'CASCADE',
  })
  group: TestGroup;

  @OneToMany(() => Answer, (answer) => answer.question, { cascade: true })
  answers: Answer[];
}
