import type { Server } from "node:http";
import { createApp } from "./app.js";
import { closeDB, connectDB } from "./config/db.js";
import { env } from "./config/env.js";

let server: Server | null = null;

async function startServer() {
  try {
    await connectDB();
    console.log(`Connected to MongoDB database: ${env.DB_NAME}`);

    const app = createApp();
    server = app.listen(env.PORT, () => {
      console.log(
        `Kindora backend server running in ${env.NODE_ENV} mode on port ${env.PORT}`
      );
    });
  } catch (err) {
    console.error("Failed to start server:", err);
    process.exit(1);
  }
}

async function shutdown(signal: string, exitCode = 0) {
  console.log(`Received ${signal}. Shutting down gracefully...`);
  if (server) {
    await new Promise<void>((resolve) => {
      server?.close(() => resolve());
    });
  }
  await closeDB();
  process.exitCode = exitCode;
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Promise Rejection:", reason);
  void shutdown("unhandledRejection", 1);
});

process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
  void shutdown("uncaughtException", 1);
});

void startServer();
