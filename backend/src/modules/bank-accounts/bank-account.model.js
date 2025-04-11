import mongoose from "mongoose";
import { baseSchemaOptions } from "../../utils/modelOptions.js";

const bankAccountSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    short: { type: String, required: true, trim: true, uppercase: true, maxlength: 8 },
    accountTitle: { type: String, required: true, trim: true, maxlength: 160 },
    accountNumber: { type: String, required: true, trim: true, maxlength: 60 },
    type: { type: String, trim: true, maxlength: 80, default: "" },
    openingBalance: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "Opening balance must be a whole PKR amount.",
      },
    },
    tone: { type: String, trim: true, maxlength: 40, default: "" },
    isActive: { type: Boolean, default: true },
  },
  baseSchemaOptions
);

bankAccountSchema.index({ name: 1 }, { unique: true });
bankAccountSchema.index({ accountNumber: 1 }, { unique: true });

export const BankAccount = mongoose.model("BankAccount", bankAccountSchema);
export default BankAccount;
