import { AppError } from "../utils/AppError.js";
import { env } from "../config/env.js";

export function notFound(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

function duplicateFieldMessage(error) {
  const keys = Object.keys(error.keyValue || error.keyPattern || {});
  return keys.length
    ? `A record with this ${keys.join(", ")} already exists.`
    : "A record with these details already exists.";
}

export function errorHandler(error, req, res, _next) {
  let status = Number(error.statusCode) || 500;
  let message = error.message || "Something went wrong.";
  let errors = Array.isArray(error.errors) ? error.errors : null;

  if (error.name === "ZodError") {
    status = 400;
    message = "Validation failed.";
    errors = (error.issues || []).map((issue) => ({
      field: issue.path.join(".") || "body",
      message: issue.message,
    }));
  } else if (error.name === "ValidationError" && error.errors) {
    status = 400;
    message = "Validation failed.";
    errors = Object.values(error.errors).map((item) => ({
      field: item.path,
      message: item.message,
    }));
  } else if (error.name === "CastError") {
    status = 400;
    message = `Invalid value for ${error.path}.`;
  } else if (error.code === 11000) {
    status = 409;
    message = duplicateFieldMessage(error);
  } else if (error.name === "TokenExpiredError") {
    status = 401;
    message = "Session expired. Please sign in again.";
  } else if (error.name === "JsonWebTokenError") {
    status = 401;
    message = "Invalid authentication token.";
  } else if (error.name === "MulterError") {
    status = 400;
    message =
      error.code === "LIMIT_FILE_SIZE"
        ? `File is too large. Maximum size is ${env.UPLOAD_MAX_MB} MB.`
        : `Upload failed: ${error.message}`;
  }

  if (status >= 500) {
    console.error(`[error] ${req.method} ${req.originalUrl}`, error);
    if (env.isProd) message = "Something went wrong. Please try again later.";
  }

  if (res.headersSent) return;

  const payload = { success: false, message };
  if (errors && errors.length) payload.errors = errors;
  if (!env.isProd && status >= 500) payload.stack = error.stack;
  res.status(status).json(payload);
}

export default errorHandler;
