import app from "../src/app.js";
import { connectDB } from "../src/config/db.js";

// Vercel invokes this handler per request. Ensure MongoDB is ready before
// Express reaches any route that reads or writes database models.
export default async function handler(req, res) {
  try {
    await connectDB();
    return app(req, res);
  } catch (error) {
    console.error("[vercel] database connection failed:", error.message);
    return res.status(503).json({
      success: false,
      message: "Database is unavailable. Check the server logs for the connection error.",
    });
  }
}
