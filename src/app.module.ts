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

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.getOrThrow('DB_HOST'),
        port: +configService.getOrThrow('DB_PORT'),
        username: configService.getOrThrow('DB_USERNAME'),
        password: configService.getOrThrow('DB_PASSWORD'),
        database: configService.getOrThrow('DB_NAME'),
        autoLoadEntities: true,
        synchronize: true,
      }),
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
  controllers: [],
  providers: [],
})
export class AppModule {}
