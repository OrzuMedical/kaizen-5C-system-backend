import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './features/auth/auth.module';
import { RolesModule } from './features/roles/roles.module';
import { UsersModule } from './features/users/users.module';
import { PermissionsModule } from './features/permissions/permissions.module';
import { TestsModule } from './features/tests/tests.module';
import { AnalyticsModule } from './features/analytics/analytics.module';
import { BranchesModule } from './features/branches/branches.module';
import { SolutionsModule } from './features/solutions/solutions.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      useFactory: (configService: ConfigService) => {
        const dbPort = Number(configService.getOrThrow('DB_PORT'));

        if (!Number.isInteger(dbPort) || dbPort <= 0) {
          throw new Error('DB_PORT must be a positive integer');
        }

        return {
          type: 'postgres',
          host: configService.getOrThrow('DB_HOST'),
          port: dbPort,
          username: configService.getOrThrow('DB_USERNAME'),
          password: configService.getOrThrow('DB_PASSWORD'),
          database: configService.getOrThrow('DB_NAME'),
          autoLoadEntities: true,
          synchronize: configService.get('DB_SYNCHRONIZE', 'true') === 'true',
        };
      },
      inject: [ConfigService],
      imports: [ConfigModule],
    }),
    AuthModule,
    PermissionsModule,
    RolesModule,
    UsersModule,
    TestsModule,
    AnalyticsModule,
    BranchesModule,
    SolutionsModule,
  ],
  controllers: [HealthController],
  providers: [],
})
export class AppModule {}
