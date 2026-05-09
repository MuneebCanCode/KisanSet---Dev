/**
 * Structured logger for insurance operations.
 * Thin wrapper around console.log/warn/error with [insurance] prefix
 * and JSON context for observability.
 */

type LogLevel = "INFO" | "WARN" | "ERROR" | "CRITICAL";

interface LogContext {
  operation: string;
  policyId?: string;
  farmerId?: string;
  [key: string]: unknown;
}

function formatEntry(level: LogLevel, ctx: LogContext): string {
  return `[insurance] [${level}] ${JSON.stringify({ timestamp: new Date().toISOString(), level, ...ctx })}`;
}

export const insuranceLogger = {
  /** INFO: policy creation, activation, cancellation, premium calculations */
  info(ctx: LogContext): void {
    console.log(formatEntry("INFO", ctx));
  },

  /** WARN: data insufficiency skips, stale weather data, idempotency dedup hits */
  warn(ctx: LogContext): void {
    console.warn(formatEntry("WARN", ctx));
  },

  /** ERROR: Solana tx failures, OpenWeatherMap API failures, DB update failures */
  error(ctx: LogContext): void {
    console.error(formatEntry("ERROR", ctx));
  },

  /** CRITICAL: payout failures after all retries, pool low balance, DB↔chain inconsistencies */
  critical(ctx: LogContext): void {
    console.error(formatEntry("CRITICAL", ctx));
  },
};
