import mongoose from "mongoose";
import { baseSchemaOptions } from "../../utils/modelOptions.js";
import { derivePendingStatus } from "../../utils/finance.js";

const pendingPaymentSchema = new mongoose.Schema(
  {
    vehicleNumber: { type: String, required: true, trim: true, maxlength: 40 },
    pageNo: { type: Number, default: null, min: 0 },
    customerName: { type: String, required: true, trim: true, maxlength: 120 },
    contact: { type: String, trim: true, maxlength: 40, default: "" },
    totalAmount: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Total amount must be a whole PKR amount.",
      },
    },
    receivedTotal: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "Received total must be a whole PKR amount.",
      },
    },
    dueDate: { type: Date, default: null },
    status: {
      type: String,
      enum: ["pending", "partial", "paid"],
      default: "pending",
      index: true,
    },
    note: { type: String, trim: true, maxlength: 500, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    voidReason: { type: String, trim: true, maxlength: 300, default: "" },
  },
  baseSchemaOptions
);

pendingPaymentSchema.index({ status: 1, dueDate: 1 });
pendingPaymentSchema.index({ customerName: 1 });
pendingPaymentSchema.index({ vehicleNumber: 1 });
pendingPaymentSchema.index({ voidedAt: 1 });

pendingPaymentSchema.virtual("pendingAmount").get(function pendingAmountVirtual() {
  return Math.max(0, this.totalAmount - this.receivedTotal);
});

pendingPaymentSchema.pre("validate", function deriveStatus() {
  this.status = derivePendingStatus(this.totalAmount, this.receivedTotal);
});

export const PendingPayment = mongoose.model("PendingPayment", pendingPaymentSchema);
export default PendingPayment;
