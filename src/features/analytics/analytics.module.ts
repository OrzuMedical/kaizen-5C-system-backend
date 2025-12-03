
import { Module } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { AnalyticsController } from './analytics.controller';
import { SolutionsModule } from '../solutions/solutions.module'; // Импорт данных

@Module({
  imports: [
    SolutionsModule, 
  ],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}