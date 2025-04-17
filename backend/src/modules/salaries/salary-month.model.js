import mongoose from "mongoose";
import { baseSchemaOptions } from "../../utils/modelOptions.js";

const integer = (message) => ({
  validator: Number.isInteger,
  message,
});

const salaryMonthSchema = new mongoose.Schema(
  {
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Staff",
      required: true,
      index: true,
    },
    monthKey: {
      type: String,
      required: true,
      match: [/^\d{4}-(0[1-9]|1[0-2])$/, "Month must use YYYY-MM format."],
    },
    date: { type: Date, required: true },
    salary: {
      type: Number,
      required: true,
      min: 0,
      validate: integer("Salary must be a whole PKR amount."),
    },
    description: { type: String, trim: true, maxlength: 200, default: "Monthly Salary" },
    advance: {
      type: Number,
      default: 0,
      min: 0,
      validate: integer("Advance must be a whole PKR amount."),
    },
    debit: {
      type: Number,
      default: 0,
      min: 0,
      validate: integer("Debit must be a whole PKR amount."),
    },
    paidTotal: {
      type: Number,
      default: 0,
      min: 0,
      validate: integer("Paid total must be a whole PKR amount."),
    },
    note: { type: String, trim: true, maxlength: 500, default: "" },
    method: { type: String, enum: ["Cash", "Bank"], default: "Bank" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    voidReason: { type: String, trim: true, maxlength: 300, default: "" },
  },
  baseSchemaOptions
);

salaryMonthSchema.index(
  { staffId: 1, monthKey: 1 },
  {
    unique: true,
    partialFilterExpression: { voidedAt: null },
    name: "uniq_active_staff_month",
  }
);
salaryMonthSchema.index({ staffId: 1, monthKey: -1 });
salaryMonthSchema.index({ date: 1 });

salaryMonthSchema.virtual("net").get(function netVirtual() {
  return Math.max(0, this.salary - this.advance - this.debit);
});

salaryMonthSchema.virtual("remaining").get(function remainingVirtual() {
  return Math.max(0, this.net - this.paidTotal);
});

salaryMonthSchema.virtual("paid").get(function paidVirtual() {
  return this.advance + this.paidTotal;
});

export const SalaryMonth = mongoose.model("SalaryMonth", salaryMonthSchema);
export default SalaryMonth;
