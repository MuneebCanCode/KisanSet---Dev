const REQUIRED_SERVER_VARS = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'PINATA_API_KEY',
  'PINATA_SECRET_KEY',
  'KAST_API_KEY',
  'SOLANA_AUTHORITY_KEYPAIR',
  'OPENWEATHERMAP_API_KEY',
  'CRON_SECRET',
  'ADMIN_API_KEY',
] as const;

const REQUIRED_PUBLIC_VARS = [
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SOLANA_NETWORK',
  'SOLANA_RPC_URL',
  'KAST_PROGRAM_ID',
  'MERKLE_TREE_ADDRESS',
  'APP_URL',
] as const;

/**
 * Validates that all required environment variables are set.
 * Throws a descriptive Error listing all missing variables if any are absent.
 */
export function validateEnv(): void {
  const missing = [...REQUIRED_SERVER_VARS, ...REQUIRED_PUBLIC_VARS].filter(
    (key) => !process.env[key]
  );

  if (missing.length > 0) {
    throw new Error(`Missing environment variables: ${missing.join(', ')}`);
  }
}

/**
 * Returns true if all required environment variables are present.
 * Useful for the health check endpoint where throwing is not desired.
 */
export function isEnvValid(): boolean {
  try {
    validateEnv();
    return true;
  } catch {
    return false;
  }
}
