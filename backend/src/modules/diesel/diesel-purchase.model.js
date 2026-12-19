import mongoose from "mongoose";
import { baseSchemaOptions } from "../../utils/modelOptions.js";

const dieselPaymentSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true },
    amount: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Payment must be a whole PKR amount.",
      },
    },
    method: { type: String, enum: ["Cash", "Bank", "Cheque"], default: "Cash" },
    note: { type: String, trim: true, maxlength: 200, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true, versionKey: false }
);

const dieselPurchaseSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true },
    vehicleNo: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    pumpName: { type: String, required: true, trim: true, maxlength: 120 },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Diesel quantity must be a whole number of litres.",
      },
    },
    ratePerLitre: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Rate per litre must be a whole PKR amount.",
      },
    },
    totalAmount: { type: Number, required: true, min: 0, default: 0 },
    paidAmount: { type: Number, required: true, min: 0, default: 0 },
    status: {
      type: String,
      enum: ["Pending", "Partially Paid", "Paid"],
      default: "Pending",
    },
    comments: { type: String, trim: true, maxlength: 300, default: "" },
    payments: { type: [dieselPaymentSchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  baseSchemaOptions
);

dieselPurchaseSchema.index({ date: -1 });
dieselPurchaseSchema.index({ vehicleNo: 1, date: -1 });
dieselPurchaseSchema.index({ pumpName: 1, date: -1 });
dieselPurchaseSchema.index({ status: 1, date: -1 });

dieselPurchaseSchema.pre("validate", function calculateDieselTotals() {
  const quantity = Math.max(0, Math.round(Number(this.quantity) || 0));
  const rate = Math.max(0, Math.round(Number(this.ratePerLitre) || 0));
  const paid = (this.payments || []).reduce(
    (sum, payment) => sum + Math.max(0, Math.round(Number(payment.amount) || 0)),
    0
  );

  this.totalAmount = quantity * rate;
  this.paidAmount = paid;

  if (paid <= 0) {
    this.status = "Pending";
  } else if (paid >= this.totalAmount) {
    this.status = "Paid";
  } else {
    this.status = "Partially Paid";
  }
});

export const DieselPurchase = mongoose.model("DieselPurchase", dieselPurchaseSchema);
export default DieselPurchase;
