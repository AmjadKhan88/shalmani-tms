import mongoose from "mongoose";
import { baseSchemaOptions } from "../../utils/modelOptions.js";

const salaryPaymentSchema = new mongoose.Schema(
  {
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Staff",
      required: true,
      index: true,
    },
    salaryMonthId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SalaryMonth",
      required: true,
      index: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Payment must be a whole PKR amount.",
      },
    },
    date: { type: Date, required: true },
    method: { type: String, enum: ["Cash", "Bank"], default: "Bank" },
    reference: { type: String, trim: true, maxlength: 100, default: "" },
    note: { type: String, trim: true, maxlength: 500, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    voidReason: { type: String, trim: true, maxlength: 300, default: "" },
  },
  baseSchemaOptions
);

salaryPaymentSchema.index({ salaryMonthId: 1, date: -1 });
salaryPaymentSchema.index({ staffId: 1, date: -1 });

export const SalaryPayment = mongoose.model("SalaryPayment", salaryPaymentSchema);
export default SalaryPayment;
