import { AppError } from "../utils/AppError.js";

export const WRITE_ROLES = ["admin", "accountant"];

export function authorize(...roles) {
  const allowed = roles.flat().filter(Boolean);
  return (req, _res, next) => {
    if (!req.user) return next(new AppError("Authentication required. Please sign in.", 401));
    if (!allowed.includes(req.user.role)) {
      return next(new AppError("You do not have permission to perform this action.", 403));
    }
    return next();
  };
}

export const requireAdmin = authorize("admin");
export const requireWrite = authorize(WRITE_ROLES);
export default authorize;
