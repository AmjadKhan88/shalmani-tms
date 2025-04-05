import { AppError } from "../utils/AppError.js";

function formatIssues(error) {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "body",
    message: issue.message,
  }));
}

export function validate(schema, source = "body") {
  return (req, _res, next) => {
    const input = source === "params" ? req.params : req[source] ?? {};
    const result = schema.safeParse(input);
    if (!result.success) {
      return next(new AppError("Validation failed.", 400, formatIssues(result.error)));
    }
    if (source === "params") {
      Object.assign(req.params, result.data);
    } else {
      req[source] = result.data;
    }
    return next();
  };
}

export function validateQuery(schema) {
  return validate(schema, "query");
}

export function validateBody(schema) {
  return validate(schema, "body");
}

export function validateParams(schema) {
  return validate(schema, "params");
}

export default validate;
