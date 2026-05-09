import { createServiceRoleClient } from "./supabase";

/**
 * All valid tx_type values for the harvest_tx_log table.
 * Matches the CHECK constraint in the database schema.
 *
 * Requirements: 7.5, 7.7
 */
export type HarvestTxType =
  | "mint"
  | "purchase"
  | "deposit_settlement"
  | "settle_batch"
  | "refund_batch"
  | "close_offering"
  | "close_for_purchases"
  | "status_change";

type LogLevel = "INFO" | "WARN" | "ERROR" | "CRITICAL";

interface LogContext {
  operation: string;
  offeringId?: string;
  txType?: HarvestTxType;
  [key: string]: unknown;
}

function formatEntry(level: LogLevel, ctx: LogContext): string {
  return `[harvest] [${level}] ${JSON.stringify({ timestamp: new Date().toISOString(), level, ...ctx })}`;
}

/** Structured logger for harvest operations with [harvest] prefix. */
export const harvestLogger = {
  info(ctx: LogContext): void {
    console.log(formatEntry("INFO", ctx));
  },
  warn(ctx: LogContext): void {
    console.warn(formatEntry("WARN", ctx));
  },
  error(ctx: LogContext): void {
    console.error(formatEntry("ERROR", ctx));
  },
  critical(ctx: LogContext): void {
    console.error(formatEntry("CRITICAL", ctx));
  },
};

/**
 * Logs a Solana transaction or status change event to the harvest_tx_log table.
 *
 * For 'status_change' events, tx_signature is null and error_details stores
 * the old_status → new_status transition string.
 *
 * Requirements: 7.5, 7.7
 */
export async function logHarvestTx(params: {
  offering_id: string;
  tx_type: HarvestTxType;
  tx_signature: string | null;
  status: "submitted" | "confirmed" | "failed";
  error_details?: string;
}): Promise<void> {
  const { offering_id, tx_type, tx_signature, status, error_details } = params;

  harvestLogger.info({
    operation: "logHarvestTx",
    offeringId: offering_id,
    txType: tx_type,
    txSignature: tx_signature,
    status,
    errorDetails: error_details,
  });

  try {
    const supabase = createServiceRoleClient();

    const { error } = await supabase.from("harvest_tx_log").insert({
      offering_id,
      tx_type,
      tx_signature,
      status,
      error_details: error_details ?? null,
      confirmed_at: status === "confirmed" ? new Date().toISOString() : null,
    });

    if (error) {
      harvestLogger.error({
        operation: "logHarvestTx:insert",
        offeringId: offering_id,
        txType: tx_type,
        dbError: error.message,
      });
    }
  } catch (err) {
    harvestLogger.critical({
      operation: "logHarvestTx:exception",
      offeringId: offering_id,
      txType: tx_type,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
