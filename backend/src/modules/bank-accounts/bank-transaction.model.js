import mongoose from "mongoose";
import { baseSchemaOptions } from "../../utils/modelOptions.js";

const bankTransactionSchema = new mongoose.Schema(
  {
    accountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "BankAccount",
      required: true,
      index: true,
    },
    date: { type: Date, required: true },
    type: { type: String, enum: ["received", "sent"], required: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 300, default: "" },
    amount: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Transaction amount must be a whole PKR amount.",
      },
    },
    reference: { type: String, trim: true, maxlength: 120, default: "" },
    attachmentUrl: { type: String, trim: true, default: "" },
    attachmentPublicId: { type: String, trim: true, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    voidReason: { type: String, trim: true, maxlength: 300, default: "" },
  },
  baseSchemaOptions
);

bankTransactionSchema.index({ accountId: 1, date: -1 });
bankTransactionSchema.index({ date: -1 });
bankTransactionSchema.index({ voidedAt: 1 });

export const BankTransaction = mongoose.model("BankTransaction", bankTransactionSchema);
export default BankTransaction;
