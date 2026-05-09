import { Router } from "express";
import { requireAuth } from "../services/auth.js";
import { validateEnv } from "../lib/env.js";
import { createServiceRoleClient } from "../lib/supabase.js";

const router = Router();

router.get("/session/:sessionId", requireAuth, async (req, res) => {
  try {
    validateEnv();
  } catch (error) {
    console.error("Environment validation failed:", error);
    res.status(500).json({ error: "Server configuration error" });
    return;
  }

  const user = req.user!;
  const { sessionId } = req.params;

  if (!sessionId) {
    res.status(400).json({ error: "Session ID is required" });
    return;
  }

  const serviceClient = createServiceRoleClient();

  const { data: session, error: sessionError } = await serviceClient
    .from("verification_sessions")
    .select("*")
    .eq("id", sessionId)
    .single();

  if (sessionError || !session) {
    res.status(404).json({ error: "Verification session not found" });
    return;
  }

  if (user.email !== session.desktop_gmail && user.email !== session.mobile_gmail) {
    res.status(403).json({ error: "Identity mismatch: your account does not match this session" });
    return;
  }

  res.status(200).json({ session });
});

export default router;
