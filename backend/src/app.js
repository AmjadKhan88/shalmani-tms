import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import express from "express";
import compression from "compression";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env.js";
import routes from "./routes/index.js";
import healthRoutes from "./modules/health/health.routes.js";
import { apiLimiter } from "./middleware/rateLimit.js";
import { sanitizeRequest } from "./middleware/sanitize.js";
import { errorHandler, notFound } from "./middleware/error.js";
import { AppError } from "./utils/AppError.js";

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", env.TRUST_PROXY ? 1 : false);
app.set("json escape", true);

app.use((req, res, next) => {
  const id = String(req.headers["x-request-id"] || randomUUID());
  req.id = id;
  res.setHeader("X-Request-Id", id);
  next();
});

app.use(
  helmet({
    // The static UI loads fonts/icons from CDNs; the API does not render HTML.
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

const allowedOrigins = new Set(env.corsOrigins);

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (allowedOrigins.has(origin)) return true;
  if (env.isDev || env.isTest) {
    if (origin === "null") return true;
    return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  }
  return false;
}

app.use(
  cors({
    origin(origin, callback) {
      if (isAllowedOrigin(origin)) return callback(null, true);
      return callback(new AppError("Origin is not allowed by CORS.", 403));
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "X-Request-Id"],
    exposedHeaders: ["X-Request-Id", "Content-Disposition"],
    maxAge: 86400,
  })
);

app.use(compression());
if (!env.isTest) {
  app.use(
    morgan(env.isProd ? "combined" : "dev", {
      skip: (req) => req.path === "/health" || req.path === "/api/v1/health",
    })
  );
}

app.use(express.json({ limit: env.BODY_LIMIT }));
app.use(express.urlencoded({ extended: true, limit: env.BODY_LIMIT }));
app.use(cookieParser(env.COOKIE_SECRET || undefined));
app.use(sanitizeRequest);

app.use("/health", healthRoutes);
app.use("/api", apiLimiter);
app.use("/api/v1", routes);

if (existsSync(env.staticUiDir)) {
  const indexHtml = path.join(env.staticUiDir, "index.html");
  app.use(
    express.static(env.staticUiDir, {
      index: "index.html",
      maxAge: env.isProd ? "1h" : 0,
      fallthrough: true,
    })
  );
  if (existsSync(indexHtml)) {
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api") || req.path === "/health" || path.extname(req.path)) {
        return next();
      }
      return res.sendFile(indexHtml);
    });
  }
} else {
  app.get("/", (_req, res) => {
    res.json({
      success: true,
      message: "Geo Shalmani TMS API",
      data: { version: "1.0.0", health: "/health", basePath: "/api/v1" },
    });
  });
}

app.use(notFound);
app.use(errorHandler);

export default app;
