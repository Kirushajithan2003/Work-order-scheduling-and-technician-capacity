import { app } from "./app";
import { env } from "./config/env";
import { prisma } from "./config/prisma";

const server = app.listen(env.PORT, () => {
  console.log(`Backend API listening on http://localhost:${env.PORT}`);
  void checkDatabaseConnection();
});

async function checkDatabaseConnection() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log("PostgreSQL database connected");
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error(
      `[startup] WARNING: PostgreSQL is unreachable (${detail.split("\n").pop()?.trim() || "connection failed"}). ` +
        "Start PostgreSQL / Docker Desktop or run 'npm run dev' from the project root. " +
        "API endpoints will return 503 DATABASE_UNAVAILABLE until the database is ready."
    );
  }
}

async function shutdown(signal: string) {
  console.log(`Received ${signal}, shutting down gracefully...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
