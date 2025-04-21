import {
  cloudinary,
  CLOUDINARY_FOLDER,
  isCloudinaryConfigured,
} from "../../config/cloudinary.js";
import { AppError } from "../../utils/AppError.js";

/**
 * Uploads a validated image buffer to Cloudinary and returns safe metadata.
 */
export function uploadImageBuffer(buffer, options = {}) {
  if (!isCloudinaryConfigured) {
    throw new AppError("Image uploads are not configured on this server.", 503);
  }
  if (!buffer || !buffer.length) {
    throw new AppError("No image file was provided.", 400);
  }

  const folder = options.folder || CLOUDINARY_FOLDER;

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "image",
        allowed_formats: ["jpg", "jpeg", "png", "webp", "gif"],
        transformation: [{ quality: "auto:good", fetch_format: "auto" }],
      },
      (error, result) => {
        if (error) {
          reject(new AppError(`Cloudinary upload failed: ${error.message}`, 502));
          return;
        }
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          format: result.format,
          width: result.width,
          height: result.height,
          bytes: result.bytes,
          folder: result.folder || folder,
        });
      }
    );
    stream.end(buffer);
  });
}

export async function deleteImage(publicId) {
  if (!isCloudinaryConfigured) {
    throw new AppError("Image uploads are not configured on this server.", 503);
  }
  if (!publicId) throw new AppError("A Cloudinary public id is required.", 400);

  const ownFolder = String(publicId).startsWith(`${CLOUDINARY_FOLDER}/`);
  if (!ownFolder) {
    throw new AppError("This file does not belong to this application.", 403);
  }

  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
  } catch (error) {
    throw new AppError(`Cloudinary delete failed: ${error.message}`, 502);
  }
  return true;
}

export const uploadService = { uploadImageBuffer, deleteImage };
