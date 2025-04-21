import { asyncHandler } from "../../middleware/async.js";
import { sendSuccess } from "../../utils/apiResponse.js";
import { AppError } from "../../utils/AppError.js";
import { isCloudinaryConfigured } from "../../config/cloudinary.js";
import { uploadService } from "./upload.service.js";

export const uploadImage = asyncHandler(async (req, res) => {
  if (!isCloudinaryConfigured) {
    throw new AppError("Image uploads are not configured on this server.", 503);
  }
  if (!req.file) throw new AppError("Attach an image using the 'file' field.", 400);

  const result = await uploadService.uploadImageBuffer(req.file.buffer);
  return sendSuccess(res, { message: "Image uploaded.", data: result });
});

export const deleteImage = asyncHandler(async (req, res) => {
  const publicId =
    req.body?.publicId || req.query?.publicId || req.params?.publicId || req.params?.[0];
  if (!publicId) throw new AppError("A Cloudinary public id is required.", 400);

  await uploadService.deleteImage(decodeURIComponent(String(publicId)));
  return sendSuccess(res, { message: "Image deleted.", data: { deleted: true } });
});
