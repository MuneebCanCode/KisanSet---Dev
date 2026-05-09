import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import {
  mplBubblegum,
  mintV1,
  parseLeafFromMintV1Transaction,
} from "@metaplex-foundation/mpl-bubblegum";
import {
  publicKey,
  createSignerFromKeypair,
  keypairIdentity,
  none,
} from "@metaplex-foundation/umi";
import bs58 from "bs58";

/**
 * Mints a compressed NFT (cNFT) containing the IPFS hash as proof-of-yield metadata.
 * Uses Metaplex Bubblegum on a pre-initialized Merkle tree.
 *
 * @param ipfsHash - The IPFS content hash of the proof bundle
 * @param farmerWallet - The farmer's Solana wallet address (leaf owner)
 * @returns The cNFT asset ID as a base58 string
 */
export async function mintProofOfYield(
  ipfsHash: string,
  farmerWallet: string
): Promise<string> {
  const rpcUrl = process.env.SOLANA_RPC_URL;
  const merkleTreeAddress = process.env.MERKLE_TREE_ADDRESS;
  const authorityKeypairBase58 = process.env.SOLANA_AUTHORITY_KEYPAIR;

  if (!rpcUrl) {
    throw new Error("Missing SOLANA_RPC_URL environment variable");
  }
  if (!merkleTreeAddress) {
    throw new Error(
      "Missing MERKLE_TREE_ADDRESS environment variable"
    );
  }
  if (!authorityKeypairBase58) {
    throw new Error("Missing SOLANA_AUTHORITY_KEYPAIR environment variable");
  }

  // Create Umi instance with Bubblegum plugin
  const umi = createUmi(rpcUrl).use(mplBubblegum());

  // Decode authority keypair from bs58 and set as identity + payer
  const secretKeyBytes = bs58.decode(authorityKeypairBase58);
  const authorityKeypair = umi.eddsa.createKeypairFromSecretKey(secretKeyBytes);
  const authoritySigner = createSignerFromKeypair(umi, authorityKeypair);
  umi.use(keypairIdentity(authoritySigner));

  const merkleTree = publicKey(merkleTreeAddress);
  const leafOwner = publicKey(farmerWallet);

  // Build and send the mintV1 transaction
  const { signature } = await mintV1(umi, {
    merkleTree,
    leafOwner,
    metadata: {
      name: "KisanSet Proof of Yield",
      symbol: "KPOY",
      uri: `https://gateway.pinata.cloud/ipfs/${ipfsHash}`,
      sellerFeeBasisPoints: 0,
      collection: none(),
      creators: [
        {
          address: authoritySigner.publicKey,
          verified: false,
          share: 100,
        },
      ],
    },
  }).sendAndConfirm(umi);

  // Parse the leaf from the mint transaction to get the asset ID
  const leaf = await parseLeafFromMintV1Transaction(umi, signature);

  return leaf.id.toString();
}
