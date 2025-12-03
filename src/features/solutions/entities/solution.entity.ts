import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Test } from '../../tests/entities/test.entity';
import { Branch } from '../../branches/entities/branch.entity';
import { SolutionAnswer } from './solution-answer.entity';

@Entity('solutions')
export class Solution {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Test, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testId' })
  test: Test;

  @Column()
  testId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column()
  userId: number;

  @ManyToOne(() => Branch, { nullable: true })
  @JoinColumn({ name: 'branchId' })
  branch: Branch;

  @Column({ nullable: true })
  branchId: number | null;

  @Column({ type: 'varchar', length: 255 })
  departmentName: string;

  @Column({ type: 'int', default: 0 })
  score: number;

  @Column({ type: 'int', default: 0 })
  totalPointsPossible: number;

  @Column({ type: 'varchar', default: 'in_progress' })
  status: 'in_progress' | 'completed' | 'graded';

  @CreateDateColumn()
  startedAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  completedAt: Date | null;

  @OneToMany(() => SolutionAnswer, (answer) => answer.solution)
  answers: SolutionAnswer[];
}
