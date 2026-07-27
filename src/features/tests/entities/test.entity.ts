import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { TestGroup } from './test-group.entity';
import { User } from '../../users/entities/user.entity'; // Импорт User
import { Branch } from '@/features/branches/entities/branch.entity';

@Entity('tests')
export class Test {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  title: string;

  @OneToMany(() => TestGroup, (group) => group.test, {
    cascade: ['insert', 'update', 'remove'], // <-- ВАЖНО
    onDelete: 'CASCADE', // <-- ВАЖНО
  })
  groups: TestGroup[];

  @ManyToOne(() => Branch, { nullable: true, eager: true })
  @JoinColumn({ name: 'branchId' })
  branch: Branch;

  @Column({ nullable: true })
  branchId: number | null;

  @ManyToOne(() => User, { eager: true })
  @JoinColumn({ name: 'createdById' })
  createdBy: User;

  @Column()
  createdById: number;

  @Column('text', { array: true, default: [] })
  groupsNames: string[];

  @Column('text', { array: true, default: [] })
  departmentNames: string[];

  @Column('integer', { default: 0 })
  questionsCount: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
