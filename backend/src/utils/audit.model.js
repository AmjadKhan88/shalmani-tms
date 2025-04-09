import mongoose from "mongoose";
import { baseSchemaOptions } from "./modelOptions.js";

const auditLogSchema = new mongoose.Schema(
  {
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    action: { type: String, required: true, trim: true, maxlength: 40 },
    entityType: { type: String, required: true, trim: true, maxlength: 60 },
    entityId: { type: mongoose.Schema.Types.ObjectId, default: null },
    before: { type: mongoose.Schema.Types.Mixed, default: null },
    after: { type: mongoose.Schema.Types.Mixed, default: null },
    ip: { type: String, trim: true, default: "" },
    userAgent: { type: String, trim: true, maxlength: 400, default: "" },
    meta: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  baseSchemaOptions
);

auditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
auditLogSchema.index({ createdAt: -1 });

export const AuditLog = mongoose.model("AuditLog", auditLogSchema);
export default AuditLog;
