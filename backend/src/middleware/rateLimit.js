import rateLimit from "express-rate-limit";
import { AppError } from "../utils/AppError.js";

const handler = (_req, _res, next) => {
  next(new AppError("Too many requests. Please try again later.", 429));
};

const common = {
  standardHeaders: true,
  legacyHeaders: false,
  handler,
};

export const apiLimiter = rateLimit({
  ...common,
  windowMs: 15 * 60 * 1000,
  limit: 600,
});

export const loginLimiter = rateLimit({
  ...common,
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
});

export const writeLimiter = rateLimit({
  ...common,
  windowMs: 15 * 60 * 1000,
  limit: 300,
});
