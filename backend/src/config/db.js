import mongoose from "mongoose";
import { env } from "./env.js";

mongoose.set("strictQuery", true);

mongoose.connection.on("connected", () => {
  if (!env.isTest) console.info("[db] connected");
});

mongoose.connection.on("disconnected", () => {
  if (!env.isTest) console.warn("[db] disconnected");
});

mongoose.connection.on("reconnected", () => {
  if (!env.isTest) console.info("[db] reconnected");
});

mongoose.connection.on("error", (error) => {
  console.error("[db] connection error:", error.message);
});

export async function connectDB(uri = env.MONGODB_URI) {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 20,
    autoIndex: true,
  });
  return mongoose.connection;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function dbStatus() {
  const states = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  };
  return states[mongoose.connection.readyState] || "unknown";
}

export async function dbPing() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return false;
  try {
    await mongoose.connection.db.admin().ping();
    return true;
  } catch {
    return false;
  }
}

export default connectDB;
