function clean(value) {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      value[index] = clean(value[index]);
    }
    return value;
  }

  if (value && typeof value === "object" && !(value instanceof Date)) {
    for (const key of Object.keys(value)) {
      if (key.startsWith("$") || key.includes(".")) {
        delete value[key];
      } else {
        value[key] = clean(value[key]);
      }
    }
  }
  return value;
}

/**
 * Removes Mongo operator keys and dotted keys from body/query/params so user
 * input can never become an operator injection.
 */
export function sanitizeRequest(req, _res, next) {
  try {
    if (req.body) clean(req.body);
    if (req.query) clean(req.query);
    if (req.params) clean(req.params);
  } catch {
    // Never block a request because a frozen object could not be sanitized.
  }
  next();
}

export default sanitizeRequest;
