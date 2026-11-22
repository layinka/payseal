import {
  envelopeFromText,
  envelopeToText,
  generateSealKeys,
  open as qoreSealOpen,
  recipientOf,
  seal as qoreSeal,
  type SealKeyPair,
} from "@qorechain/qoreseal";
import { keccak256, toHex } from "viem";
import { QORE_CHAIN_ID_STRING } from "../contracts/paysealConfig.js";

export interface ConfidentialReceiptPayload {
  kind: "personal" | "invoice" | "payroll";
  title: string;
  description: string;
  amountDisplay: string;
  tokenSymbol: string;
  taxQuarter?: string;
  createdAtIso: string;
}

export interface SealedEnvelopeResult {
  envelopeText: string;
  envelopeHash: `0x${string}`;
  byteLength: number;
  recipientCount: number;
}

/**
 * Generates a fresh client-side QoreSeal (ML-KEM-1024 + X25519) keypair in browser memory.
 * Private keys never leave the user's browser.
 */
export function createLocalSealKeyPair(): SealKeyPair {
  return generateSealKeys();
}

/**
 * Encrypts a payment receipt, invoice, or pay stub client-side using ML-KEM-1024 + X25519
 * hybrid post-quantum encryption to 1..N recipients (e.g. Payer + Payee + Optional Accountant).
 */
export function sealConfidentialPayload(
  payload: ConfidentialReceiptPayload,
  recipients: SealKeyPair[],
  purpose = "payseal-invoice-v1",
): SealedEnvelopeResult {
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const envelopeBytes = qoreSeal({
    chainId: QORE_CHAIN_ID_STRING,
    purpose,
    recipients: recipients.map((k) => recipientOf(k)),
    plaintext,
  });
  const envelopeText = envelopeToText(envelopeBytes);
  const envelopeHash = keccak256(toHex(new TextEncoder().encode(envelopeText)));
  return {
    envelopeText,
    envelopeHash,
    byteLength: envelopeBytes.length,
    recipientCount: recipients.length,
  };
}

/**
 * Attempts to decrypt a `qoreseal:...` envelope using a specific recipient's keypair.
 * Returns the parsed plain-text payload if authorized, or an explicit error reason if not.
 */
export function tryOpenConfidentialPayload(
  envelopeText: string,
  keys: SealKeyPair,
  purpose = "payseal-invoice-v1",
): { ok: true; payload: ConfidentialReceiptPayload } | { ok: false; error: string } {
  try {
    const bytes = envelopeFromText(envelopeText);
    const pt = qoreSealOpen({
      chainId: QORE_CHAIN_ID_STRING,
      purpose,
      envelope: bytes,
      keys,
    });
    const parsed = JSON.parse(new TextDecoder().decode(pt)) as ConfidentialReceiptPayload;
    return { ok: true, payload: parsed };
  } catch (err) {
    const message = err instanceof Error ? err.message : "DECRYPTION_FAILED";
    return { ok: false, error: message };
  }
}
