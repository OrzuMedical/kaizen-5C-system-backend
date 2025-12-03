import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TestsService } from './tests.service';
import { TestsController } from './tests.controller';
import { Test } from './entities/test.entity';
import { TestGroup } from './entities/test-group.entity';
import { Question } from './entities/question.entity';
import { Answer } from './entities/answer.entity';
import { UsersModule } from '../users/users.module'; // Для доступа к User

@Module({
  imports: [
    TypeOrmModule.forFeature([Test, TestGroup, Question, Answer]),
    UsersModule,
  ],
  controllers: [TestsController],
  providers: [TestsService],
  exports: [TestsService, TypeOrmModule.forFeature([Test, Question])],
})
export class TestsModule {}
