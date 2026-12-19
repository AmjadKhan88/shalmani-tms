import mongoose from "mongoose";
import { baseSchemaOptions } from "../../utils/modelOptions.js";

const ownVehicleSavingSchema = new mongoose.Schema(
  {
    vehicleNo: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    month: {
      type: Number,
      required: true,
      min: 1,
      max: 12,
      validate: {
        validator: Number.isInteger,
        message: "Month must be a whole number.",
      },
    },
    amount: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Saving must be a whole PKR amount.",
      },
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  baseSchemaOptions
);

ownVehicleSavingSchema.index({ vehicleNo: 1, year: 1, month: 1 }, { unique: true });
ownVehicleSavingSchema.index({ year: -1, vehicleNo: 1 });

export const OwnVehicleSaving = mongoose.model("OwnVehicleSaving", ownVehicleSavingSchema);
export default OwnVehicleSaving;
