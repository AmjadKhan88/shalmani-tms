import mongoose from "mongoose";
import { baseSchemaOptions } from "../../utils/modelOptions.js";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required."],
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    email: {
      type: String,
      required: [true, "Email is required."],
      trim: true,
      lowercase: true,
      maxlength: 160,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ["admin", "accountant", "viewer"],
      default: "admin",
    },
    isActive: { type: Boolean, default: true },
    tokenVersion: { type: Number, default: 0, min: 0 },
    lastLoginAt: { type: Date, default: null },
    lastPasswordChangeAt: { type: Date, default: null },
  },
  baseSchemaOptions
);

userSchema.index({ email: 1 }, { unique: true });

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return import("bcryptjs").then(({ default: bcrypt }) => bcrypt.compare(candidate, this.passwordHash));
};

export const User = mongoose.model("User", userSchema);
export default User;
