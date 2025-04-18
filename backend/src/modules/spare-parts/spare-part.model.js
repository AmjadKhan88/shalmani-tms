import mongoose from "mongoose";
import { baseSchemaOptions } from "../../utils/modelOptions.js";

const sparePartSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true },
    item: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 300, default: "" },
    qty: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Quantity must be a whole number.",
      },
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "Unit price must be a whole PKR amount.",
      },
    },
    total: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "Total must be a whole PKR amount.",
      },
    },
    buyer: { type: String, trim: true, maxlength: 120, default: "" },
    vehicle: { type: String, required: true, trim: true, maxlength: 40 },
    status: { type: String, enum: ["Paid", "Pending"], default: "Pending" },
    invoiceUrl: { type: String, trim: true, default: "" },
    invoicePublicId: { type: String, trim: true, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  baseSchemaOptions
);

sparePartSchema.index({ date: -1 });
sparePartSchema.index({ vehicle: 1 });
sparePartSchema.index({ status: 1 });

sparePartSchema.pre("validate", function calculateTotal() {
  this.total = Math.max(
    0,
    Math.round((Number(this.qty) || 0) * (Number(this.unitPrice) || 0))
  );
});

export const SparePart = mongoose.model("SparePart", sparePartSchema);
export default SparePart;
