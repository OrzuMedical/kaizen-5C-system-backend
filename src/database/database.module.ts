import { Module } from '@nestjs/common';
import { MigrationsRunner } from './migrations-runner.service';

@Module({
  providers: [MigrationsRunner],
})
export class DatabaseModule {}
