import { DataSource } from 'typeorm';

/**
 * TypeORM DataSource for CLI migrations.
 * Uses env vars with sensible defaults for local Docker Compose setup.
 */
export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST ?? 'localhost',
  port: parseInt(process.env.DB_PORT ?? '5432', 10),
  username: process.env.DB_USER ?? 'flowforge',
  password: process.env.DB_PASSWORD ?? 'flowforge',
  database: process.env.DB_NAME ?? 'flowforge',
  entities: ['src/entities/*.entity.ts'],
  migrations: ['migrations/*.ts'],
  synchronize: false,
  logging: process.env.DB_LOGGING === 'true',
});
