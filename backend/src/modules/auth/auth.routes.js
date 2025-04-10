import { Router } from "express";
import { loginLimiter, writeLimiter } from "../../middleware/rateLimit.js";
import { protect, optionalAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import * as authController from "./auth.controller.js";
import { changePasswordSchema, loginSchema } from "./auth.validation.js";

const router = Router();

router.post("/login", loginLimiter, validateBody(loginSchema), authController.login);
router.post("/refresh", authController.refresh);
router.post("/logout", optionalAuth, authController.logout);
router.get("/me", protect, authController.me);
router.patch(
  "/password",
  protect,
  writeLimiter,
  validateBody(changePasswordSchema),
  authController.changePassword
);

export default router;
