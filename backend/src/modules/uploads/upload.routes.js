import { Router } from "express";
import { protect } from "../../middleware/auth.js";
import { requireWrite } from "../../middleware/roles.js";
import { writeLimiter } from "../../middleware/rateLimit.js";
import { imageUpload } from "./upload.middleware.js";
import * as controller from "./upload.controller.js";

const router = Router();
router.use(protect, requireWrite);

router.post("/image", writeLimiter, imageUpload.single("file"), controller.uploadImage);

// Cloudinary public ids contain slashes; the wildcard route keeps them intact.
router.delete("/*", writeLimiter, controller.deleteImage);

export default router;
