import * as dotenv from "dotenv";
import * as path from "path";

// Load .env from project root (parent of backend/)
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
// Fallback: also try loading from CWD (when run from root)
dotenv.config();

import express from "express";
import cors from "cors";
import healthRouter from "./routes/health.js";
import profileRouter from "./routes/profile.js";
import sessionRouter from "./routes/session.js";
import verifyRouter from "./routes/verify.js";
import loanRouter from "./routes/loan.js";
import insuranceRouter from "./routes/insurance.js";
import weatherRouter from "./routes/weather.js";
import harvestRouter from "./routes/harvest.js";
import agentRouter from "./routes/agent.js";
import adminAgentRouter from "./routes/admin-agents.js";

const app = express();
const PORT = parseInt(process.env.PORT || "4000", 10);

// ─── Middleware ──────────────────────────────────────────────────────────────

app.use(cors({
  origin: process.env.CORS_ORIGIN || "http://localhost:3000",
  credentials: true,
  allowedHeaders: ["Content-Type", "Authorization", "x-admin-api-key"],
}));

app.use(express.json({ limit: "10mb" }));

// ─── Routes ─────────────────────────────────────────────────────────────────
// All routes are mounted under /api to match the original Next.js API paths.

app.use("/api", healthRouter);
app.use("/api", profileRouter);
app.use("/api", sessionRouter);
app.use("/api", verifyRouter);
app.use("/api", loanRouter);
app.use("/api", insuranceRouter);
app.use("/api", weatherRouter);
app.use("/api", harvestRouter);
app.use("/api", agentRouter);
app.use("/api", adminAgentRouter);

// ─── Start ──────────────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`[backend] KisanSet API server running on http://localhost:${PORT}`);
});

export default app;
