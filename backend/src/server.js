import app from "./app.js";
import { env } from "./config/env.js";
import { connectDB, disconnectDB } from "./config/db.js";

let server = null;
let shuttingDown = false;

async function shutdown(signal, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.warn(`[server] ${signal} received; shutting down...`);

  const forceExit = setTimeout(() => {
    console.error("[server] forced shutdown after timeout");
    process.exit(1);
  }, 10000);
  forceExit.unref?.();

  try {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
  } catch (error) {
    console.error("[server] shutdown error:", error.message);
  } finally {
    clearTimeout(forceExit);
    process.exit(exitCode);
  }
}

async function start() {
  await connectDB();
  server = app.listen(env.PORT, () => {
    console.info(
      `[server] Geo Shalmani TMS API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`
    );
  });
  server.on("error", (error) => {
    console.error("[server] listen error:", error.message);
    shutdown("listen-error", 1);
  });
}

process.on("SIGINT", () => shutdown("SIGINT", 0));
process.on("SIGTERM", () => shutdown("SIGTERM", 0));
process.on("unhandledRejection", (reason) => {
  console.error("[server] unhandled rejection:", reason);
  shutdown("unhandledRejection", 1);
});
process.on("uncaughtException", (error) => {
  console.error("[server] uncaught exception:", error);
  shutdown("uncaughtException", 1);
});

start().catch((error) => {
  console.error("[server] failed to start:", error);
  process.exit(1);
});
