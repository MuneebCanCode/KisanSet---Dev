import axios from "axios";
import type { ProofBundle } from "@kisanset/shared/types.js";

const PINATA_PIN_JSON_URL = "https://api.pinata.cloud/pinning/pinJSONToIPFS";
const MAX_RETRIES = 3;
const INITIAL_BACKOFF_MS = 2000;

/**
 * Uploads a JSON proof bundle to IPFS via Pinata.
 * Retries up to 3 times with exponential backoff: 2s, 4s, 8s.
 * Returns the IPFS content hash (CID) on success.
 */
export async function uploadProofBundle(bundle: ProofBundle): Promise<string> {
  const apiKey = process.env.PINATA_API_KEY;
  const secretKey = process.env.PINATA_SECRET_KEY;

  if (!apiKey || !secretKey) {
    throw new Error("Missing Pinata API credentials");
  }

  let lastError: Error | undefined;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const response = await axios.post(
        PINATA_PIN_JSON_URL,
        {
          pinataContent: bundle,
          pinataMetadata: {
            name: `kisanset-proof-${bundle.sessionId}`,
          },
        },
        {
          headers: {
            "Content-Type": "application/json",
            pinata_api_key: apiKey,
            pinata_secret_api_key: secretKey,
          },
        }
      );

      return response.data.IpfsHash;
    } catch (error) {
      lastError =
        error instanceof Error ? error : new Error(String(error));

      if (attempt < MAX_RETRIES - 1) {
        const backoffMs = INITIAL_BACKOFF_MS * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }
  }

  throw new Error(
    `IPFS upload failed after ${MAX_RETRIES} attempts: ${lastError?.message ?? "Unknown error"}`
  );
}
