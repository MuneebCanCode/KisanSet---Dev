import type { Request, Response, NextFunction } from "express";

/**
 * Middleware that validates the ADMIN_API_KEY header for operator endpoints.
 * Separate from CRON_SECRET to ensure automated processes cannot approve settlements.
 *
 * Checks `authorization` or `x-admin-api-key` header against the ADMIN_API_KEY env var.
 * Returns 500 if ADMIN_API_KEY is not configured.
 * Returns 401 if the header is missing or does not match.
 *
 * Requirements: 15.2, 16.6
 */
export function requireAdminApiKey(req: Request, res: Response, next: NextFunction): void {
  const adminKey = process.env.ADMIN_API_KEY;
  if (!adminKey) {
    res.status(500).json({ error: "ADMIN_API_KEY not configured" });
    return;
  }

  const provided = req.headers["authorization"] || req.headers["x-admin-api-key"];
  if (provided !== adminKey) {
    res.status(401).json({ error: "Invalid or missing ADMIN_API_KEY" });
    return;
  }

  next();
}
