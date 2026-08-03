import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/**
 * Запускает миграции на старте приложения.
 *
 * Почему не migrationsRun: TypeORM выполняет миграции до synchronize, то есть
 * на пустой базе таблиц ещё нет. onApplicationBootstrap срабатывает после того,
 * как схема создана, поэтому порядок гарантирован.
 */
@Injectable()
export class MigrationsRunner implements OnApplicationBootstrap {
  private readonly logger = new Logger(MigrationsRunner.name);

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.configService.get('DB_MIGRATIONS_RUN', 'true') !== 'true') {
      this.logger.log('Миграции пропущены: DB_MIGRATIONS_RUN=false.');
      return;
    }

    try {
      const executed = await this.dataSource.runMigrations({
        transaction: 'each',
      });

      if (executed.length) {
        this.logger.log(
          `Применены миграции: ${executed.map((m) => m.name).join(', ')}`,
        );
      }
    } catch (error) {
      // Миграции здесь только с данными и полностью аддитивные, поэтому сбой
      // не должен ронять API и ломать отчёты. Незаписанная миграция повторится
      // при следующем старте.
      this.logger.error('Не удалось применить миграции', error);
    }
  }
}
