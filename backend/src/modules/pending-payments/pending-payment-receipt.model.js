import mongoose from "mongoose";
import { baseSchemaOptions } from "../../utils/modelOptions.js";

const pendingPaymentReceiptSchema = new mongoose.Schema(
  {
    pendingPaymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PendingPayment",
      required: true,
      index: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Receipt amount must be a whole PKR amount.",
      },
    },
    date: { type: Date, required: true },
    method: { type: String, enum: ["Cash", "Bank"], default: "Bank" },
    reference: { type: String, trim: true, maxlength: 120, default: "" },
    note: { type: String, trim: true, maxlength: 500, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    voidReason: { type: String, trim: true, maxlength: 300, default: "" },
  },
  baseSchemaOptions
);

pendingPaymentReceiptSchema.index({ pendingPaymentId: 1, date: -1 });

export const PendingPaymentReceipt = mongoose.model(
  "PendingPaymentReceipt",
  pendingPaymentReceiptSchema
);
export default PendingPaymentReceipt;
