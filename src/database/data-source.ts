import { join } from 'path';
import { DataSource } from 'typeorm';

/**
 * DataSource только для TypeORM CLI (npm run migration:*).
 * Работающее приложение настраивает TypeORM в app.module.ts.
 */
try {
  process.loadEnvFile(join(__dirname, '../../.env'));
} catch {
  // .env необязателен — в CI/Coolify переменные приходят из окружения.
}

const databaseUrl = process.env.DATABASE_URL?.trim();

const connection = databaseUrl
  ? { url: databaseUrl }
  : {
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT ?? 5432),
      username: process.env.DB_USERNAME,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
    };

export default new DataSource({
  type: 'postgres',
  ...connection,
  entities: [join(__dirname, '../features/**/entities/*.entity{.ts,.js}')],
  migrations: [join(__dirname, 'migrations/*{.ts,.js}')],
  // Схему в этом проекте создаёт synchronize при старте приложения,
  // миграции используются только для данных.
  synchronize: false,
});
