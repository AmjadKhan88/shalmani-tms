import mongoose from "mongoose";
import { baseSchemaOptions } from "../../utils/modelOptions.js";

const investmentSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, trim: true, maxlength: 400, default: "" },
    category: { type: String, required: true, trim: true, maxlength: 80, index: true },
    amount: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Investment amount must be a whole PKR amount.",
      },
    },
    method: {
      type: String,
      enum: ["Bank Transfer", "Cash", "Cheque"],
      default: "Bank Transfer",
    },
    bankAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "BankAccount",
      default: null,
    },
    attachmentUrl: { type: String, trim: true, default: "" },
    attachmentPublicId: { type: String, trim: true, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    voidReason: { type: String, trim: true, maxlength: 300, default: "" },
  },
  baseSchemaOptions
);

investmentSchema.index({ date: -1 });
investmentSchema.index({ category: 1, date: -1 });
investmentSchema.index({ voidedAt: 1 });

export const Investment = mongoose.model("Investment", investmentSchema);
export default Investment;
