import mongoose from "mongoose";
import { env } from "./env.js";

mongoose.set("strictQuery", true);

// A serverless instance may handle several requests at once and may be reused
// between invocations. Keep both the live connection and the pending connect
// operation so requests in the same instance share one MongoDB connection.
const connectionCache = globalThis.__geoShalmaniMongo ??= {
  promise: null,
  uri: null,
};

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
  if (typeof uri !== "string" || uri.trim() === "") {
    throw new Error("MONGODB_URI is missing or empty.");
  }

  const connectionUri = uri.trim();

  if (mongoose.connection.readyState === 1) {
    if (connectionCache.uri && connectionCache.uri !== connectionUri) {
      throw new Error("MongoDB is already connected with a different URI.");
    }
    return mongoose.connection;
  }

  if (connectionCache.promise) {
    if (connectionCache.uri !== connectionUri) {
      throw new Error("MongoDB connection is already being established with a different URI.");
    }
    await connectionCache.promise;
    return mongoose.connection;
  }

  connectionCache.uri = connectionUri;
  connectionCache.promise = mongoose.connect(connectionUri, {
    // Keep a small pool per serverless instance to avoid exhausting Atlas
    // connection limits when Vercel scales out.
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 15000,
    connectTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    autoIndex: env.isProd ? false : true,
  }).then(() => mongoose.connection).catch((error) => {
    connectionCache.promise = null;
    connectionCache.uri = null;
    throw error;
  });

  await connectionCache.promise;
  return mongoose.connection;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  connectionCache.promise = null;
  connectionCache.uri = null;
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
