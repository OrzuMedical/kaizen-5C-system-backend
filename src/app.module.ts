import { join } from 'path';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { AuthModule } from './features/auth/auth.module';
import { RolesModule } from './features/roles/roles.module';
import { UsersModule } from './features/users/users.module';
import { PermissionsModule } from './features/permissions/permissions.module';
import { TestsModule } from './features/tests/tests.module';
import { AnalyticsModule } from './features/analytics/analytics.module';
import { BranchesModule } from './features/branches/branches.module';
import { SolutionsModule } from './features/solutions/solutions.module';
import { HealthController } from './health.controller';
import { DepartmentsModule } from './features/departments/departments.module';
import { DatabaseModule } from './database/database.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      useFactory: (configService: ConfigService): TypeOrmModuleOptions => {
        const databaseUrl = configService.get<string>('DATABASE_URL')?.trim();
        const retryAttempts = Number(configService.get('DB_RETRY_ATTEMPTS', 30));
        const retryDelay = Number(configService.get('DB_RETRY_DELAY', 3000));

        if (!Number.isInteger(retryAttempts) || retryAttempts <= 0) {
          throw new Error('DB_RETRY_ATTEMPTS must be a positive integer');
        }

        if (!Number.isInteger(retryDelay) || retryDelay <= 0) {
          throw new Error('DB_RETRY_DELAY must be a positive integer');
        }

        const commonOptions = {
          type: 'postgres',
          autoLoadEntities: true,
          synchronize: configService.get('DB_SYNCHRONIZE', 'true') === 'true',
          migrations: [join(__dirname, 'database/migrations/*{.ts,.js}')],
          // Не migrationsRun: TypeORM запускает миграции ДО synchronize,
          // и на пустой базе они падали бы на отсутствующих таблицах.
          // Их запускает MigrationsRunner уже после создания схемы.
          migrationsRun: false,
          retryAttempts,
          retryDelay,
        } satisfies TypeOrmModuleOptions;

        if (databaseUrl) {
          return {
            ...commonOptions,
            url: databaseUrl,
          };
        }

        const dbPort = Number(configService.getOrThrow('DB_PORT'));

        if (!Number.isInteger(dbPort) || dbPort <= 0) {
          throw new Error('DB_PORT must be a positive integer');
        }

        return {
          ...commonOptions,
          host: configService.getOrThrow<string>('DB_HOST'),
          port: dbPort,
          username: configService.getOrThrow<string>('DB_USERNAME'),
          password: configService.getOrThrow<string>('DB_PASSWORD'),
          database: configService.getOrThrow<string>('DB_NAME'),
        };
      },
      inject: [ConfigService],
      imports: [ConfigModule],
    }),
    DatabaseModule,
    AuthModule,
    PermissionsModule,
    RolesModule,
    UsersModule,
    TestsModule,
    AnalyticsModule,
    BranchesModule,
    DepartmentsModule,
    SolutionsModule,
  ],
  controllers: [HealthController],
  providers: [],
})
export class AppModule {}
