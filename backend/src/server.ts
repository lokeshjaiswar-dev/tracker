import express from "express";
import http from "http";
import cors from "cors";
import path from "path";
import mongoose from "mongoose";
import dotenv from "dotenv";

import activitiesRouter from "./routes/activities";
import { initSocket } from "./socket";

dotenv.config();

const PORT = Number(process.env.PORT) || 4000;
const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/audit_feed";
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:5173";

const app = express();
const server = http.createServer(app);

app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json());

// Serve uploaded images/video files statically so <img>/<video> tags on the
// frontend can point straight at /uploads/<filename>.
app.use("/uploads", express.static(path.join(__dirname, "..", "uploads")));

app.get("/health", (_req, res) => res.json({ status: "ok" }));

app.use("/activities", activitiesRouter);

// Generic error handler (also catches Multer file-type/size errors).
app.use(
  (err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error("Unhandled error:", err.message);
    res.status(500).json({ error: err.message || "Internal server error" });
  }
);

initSocket(server, CLIENT_ORIGIN);

async function start() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log("MongoDB connected:", MONGO_URI);
  } catch (err) {
    console.error("MongoDB connection failed. Retrying in 5s...", err);
    setTimeout(start, 5000);
    return;
  }

  server.listen(PORT, () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

start();

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection:", reason);
});
