import "dotenv/config";
import { defineConfig, env } from "prisma/config";

// Prisma CLI は直接接続の DATABASE_URL_UNPOOLED を使う（bootstrap 1.5）
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: env("DATABASE_URL_UNPOOLED"),
  },
});
