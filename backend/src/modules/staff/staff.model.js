import mongoose from "mongoose";
import { baseSchemaOptions } from "../../utils/modelOptions.js";
import { effectiveMonthlySalary } from "../../utils/salary.js";

const staffSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required."],
      trim: true,
      minlength: 2,
      maxlength: 80,
      index: true,
    },
    role: {
      type: String,
      enum: ["Driver", "Helper"],
      default: "Driver",
      index: true,
    },
    phone: { type: String, trim: true, maxlength: 30, default: "" },
    email: { type: String, trim: true, lowercase: true, maxlength: 160, default: "" },
    cnic: { type: String, trim: true, default: "" },
    joiningDate: { type: Date, default: null },
    salary: {
      type: Number,
      required: [true, "Monthly salary is required."],
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "Salary must be a whole PKR amount.",
      },
    },
    daysWorked: {
      type: Number,
      default: 30,
      min: 0,
      max: 30,
      validate: {
        validator: Number.isInteger,
        message: "Days worked must be a whole number.",
      },
    },
    deduction: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "Deduction must be a whole PKR amount.",
      },
    },
    status: {
      type: String,
      enum: ["active", "stopped"],
      default: "active",
      index: true,
    },
    // Kept in sync with status for UI compatibility.
    stopped: { type: Boolean, default: false },
    note: { type: String, trim: true, maxlength: 500, default: "" },
    photoUrl: { type: String, trim: true, default: "" },
    photoPublicId: { type: String, trim: true, default: "" },
    isActive: { type: Boolean, default: true },
  },
  baseSchemaOptions
);

staffSchema.index({ role: 1, name: 1 });
staffSchema.index({ cnic: 1 }, { unique: true, sparse: true });

staffSchema.virtual("effectiveSalary").get(function effectiveSalaryVirtual() {
  return effectiveMonthlySalary(this);
});

staffSchema.pre("validate", function normalizeStaff() {
  if (this.cnic) {
    this.cnic = String(this.cnic).replace(/\D/g, "");
    if (this.cnic.length !== 13) this.invalidate("cnic", "CNIC must contain 13 digits.");
  } else {
    this.cnic = undefined;
  }

  if (this.phone) {
    const trimmed = String(this.phone).trim();
    const hasPlus = trimmed.startsWith("+");
    const digits = trimmed.replace(/\D/g, "");
    this.phone = hasPlus ? `+${digits}` : digits;
  }

  if (this.stopped) this.status = "stopped";
  else if (this.status === "stopped") this.stopped = true;
  else {
    this.status = "active";
    this.stopped = false;
  }
});

export const Staff = mongoose.model("Staff", staffSchema);
export default Staff;
