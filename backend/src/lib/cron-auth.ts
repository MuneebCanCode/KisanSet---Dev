import type { Request, Response, NextFunction } from "express";

/**
 * Middleware that validates the CRON_SECRET header for cron webhook endpoints.
 * Checks both `x-cron-secret` and `cron-secret` headers.
 *
 * Returns 500 if CRON_SECRET is not configured.
 * Returns 401 if the header is missing or does not match.
 *
 * Requirements: 4.9, 5.7, 10.9
 */
export function requireCronSecret(req: Request, res: Response, next: NextFunction): void {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    res.status(500).json({ error: "CRON_SECRET not configured" });
    return;
  }

  const provided = req.headers["x-cron-secret"] || req.headers["cron-secret"];
  if (provided !== cronSecret) {
    res.status(401).json({ error: "Invalid or missing CRON_SECRET" });
    return;
  }

  next();
}
