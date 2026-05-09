import rateLimit from "express-rate-limit";

/**
 * General rate limiter for read endpoints.
 * 100 requests per 15 minutes per IP.
 */
export const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests, please try again later" },
});

/**
 * Mutation rate limiter for purchase, activate, and cancel endpoints.
 * 10 requests per minute per IP.
 */
export const mutationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many mutation requests, please try again later" },
});

/**
 * Premium calculation rate limiter.
 * 30 requests per minute per IP — higher limit because the UI
 * calls this frequently during parameter changes.
 */
export const premiumLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many premium calculation requests, please try again later" },
});
