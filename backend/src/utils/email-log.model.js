import mongoose from "mongoose";
import { baseSchemaOptions } from "./modelOptions.js";

const emailLogSchema = new mongoose.Schema(
  {
    to: { type: String, required: true, trim: true, lowercase: true, maxlength: 200 },
    subject: { type: String, required: true, trim: true, maxlength: 300 },
    template: { type: String, required: true, trim: true, maxlength: 80 },
    status: {
      type: String,
      enum: ["queued", "sent", "failed"],
      default: "queued",
      index: true,
    },
    error: { type: String, trim: true, maxlength: 1000, default: "" },
    providerId: { type: String, trim: true, default: "" },
    relatedType: { type: String, trim: true, maxlength: 60, default: "" },
    relatedId: { type: mongoose.Schema.Types.ObjectId, default: null },
    attempts: { type: Number, default: 1, min: 1 },
    sentAt: { type: Date, default: null },
  },
  baseSchemaOptions
);

emailLogSchema.index({ createdAt: -1 });
emailLogSchema.index({ status: 1, createdAt: -1 });

export const EmailLog = mongoose.model("EmailLog", emailLogSchema);
export default EmailLog;
