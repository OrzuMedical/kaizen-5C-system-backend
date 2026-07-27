import {
  Entity,
  Column,
  ManyToOne,
  OneToMany,
  PrimaryColumn,
  JoinColumn,
} from 'typeorm';
import { Test } from './test.entity';
import { Question } from './question.entity';

@Entity('test_groups')
export class TestGroup {
  @PrimaryColumn({ type: 'varchar', length: 21 })
  id: string;

  @Column()
  name: string;

  @Column({ default: true })
  isActive: boolean;

  @ManyToOne(() => Test, (test) => test.groups, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'testId' }) // Или другое имя колонки
  test: Test;

  @OneToMany(() => Question, (question) => question.group, { cascade: true })
  questions: Question[];
}
