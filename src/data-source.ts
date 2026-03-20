// TypeORM CLI data source — used only by `make migrate` / `make migrate-down`.
// The NestJS app uses the TypeOrmModule config in app.module.ts at runtime.
import 'dotenv/config';
import { DataSource } from 'typeorm';

export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? '5432'),
  database: process.env.DB_NAME ?? 'legacy_age',
  username: process.env.DB_USER ?? 'legacy',
  password: process.env.DB_PASS,
  synchronize: false,
  logging: false,
  // Use TypeScript source paths — ts-node compiles these on the fly for the CLI.
  entities: ['src/**/*.entity.ts'],
  migrations: ['migrations/*.ts'],
});
