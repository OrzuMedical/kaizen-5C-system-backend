import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Solution } from './entities/solution.entity';
import { SolutionAnswer } from './entities/solution-answer.entity';
import { TestsModule } from '../tests/tests.module';
import { UsersModule } from '../users/users.module';
import { SolutionsController } from './solutions.controller';
import { SolutionsService } from './solutions.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Solution, SolutionAnswer]),
    TestsModule,
    UsersModule,
  ],
  controllers: [SolutionsController],
  providers: [SolutionsService],
  exports: [
    SolutionsService,
    TypeOrmModule.forFeature([Solution, SolutionAnswer]),
  ],
})
export class SolutionsModule {}
