/**
 * window.ts — Unified QoreChain PQC Key, QoreSeal KEM Key & Scoped EVM Window Helper.
 *
 * Commands:
 *   pnpm window status                           Show 0x/qor1 addresses, ML-DSA-87 key, ML-KEM-1024 key & EVM window
 *   pnpm window register                         Register the account's ML-DSA-87 key once (with proof of possession)
 *   pnpm window register-kem                     Register the account's QoreSeal ML-KEM-1024 encryption key on-chain
 *   pnpm window open                             Open an unscoped EVM deployment window (needed for contract deploys)
 *   pnpm window open-scoped 0xAddr1,0xAddr2      Open a tightly scoped operational EVM window restricted to specific contracts
 *   pnpm window close                            Immediately close any open EVM window
 *   pnpm window recovery-code                    Generate a new QRC1 recovery code
 */
import { StargateClient } from "@cosmjs/stargate";
import {
  EthNativeSigner,
  buildRegisterPqcKeyMsg,
  closeEvmWindowMsg,
  deriveUnifiedAccount,
  fetchPqcStatus,
  generatePqcRecoveryCode,
  isRegisteredPqcKey,
  isValidRecoveryCode,
  openEvmWindowMsg,
  signProofOfPossession,
  unifiedAccountFromSeed,
  type UnifiedAccount,
} from "@qorechain/sdk";
import { evmWindowCost, evmWindowStatus } from "@qorechain/evm";
import {
  buildRegisterKemKeyMessage,
  deriveSealKeys,
  sealKeysFromSeed,
} from "@qorechain/qoreseal";
import { fetchKemKey } from "@qorechain/qoreseal/network";
import { keccak256, toHex } from "viem";

const NETWORKS = {
  testnet: {
    chainId: "qorechain-diana",
    rest: "https://api-testnet.qore.host",
    rpc: "https://rpc-testnet.qore.host",
  },
  mainnet: {
    chainId: "qorechain-vladi",
    rest: "https://api.qore.host",
    rpc: "https://rpc.qore.host",
  },
} as const;

type NetworkName = keyof typeof NETWORKS;

function network(): (typeof NETWORKS)[NetworkName] {
  const name = (process.env.QORE_NETWORK ?? "testnet") as NetworkName;
  const n = NETWORKS[name];
  if (!n) throw new Error(`QORE_NETWORK must be "testnet" or "mainnet", got "${name}"`);
  return n;
}

async function account(): Promise<UnifiedAccount> {
  const mnemonic = process.env.QORE_MNEMONIC?.trim();
  if (mnemonic) return deriveUnifiedAccount(mnemonic, 0);
  const key = process.env.PRIVATE_KEY?.trim();
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error("Set QORE_MNEMONIC, or PRIVATE_KEY as 0x followed by 64 hex characters, in .env");
  }
  const recoveryCode = process.env.QORE_PQC_RECOVERY_CODE?.trim();
  if (!recoveryCode) {
    throw new Error(
      "Set QORE_PQC_RECOVERY_CODE in .env (create one with `pnpm window recovery-code`), or set QORE_MNEMONIC instead.",
    );
  }
  if (!isValidRecoveryCode(recoveryCode)) {
    throw new Error("QORE_PQC_RECOVERY_CODE is not a valid QRC1 recovery code");
  }
  return unifiedAccountFromSeed(Uint8Array.from(Buffer.from(key.slice(2), "hex")), { recoveryCode });
}

function deriveLocalSealKeys() {
  const mnemonic = process.env.QORE_MNEMONIC?.trim();
  if (mnemonic) {
    return deriveSealKeys({ mnemonic, index: 0 });
  }
  const key = process.env.PRIVATE_KEY?.trim();
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error("Set QORE_MNEMONIC or PRIVATE_KEY in .env to derive QoreSeal ML-KEM-1024 keys");
  }
  // Deterministically derive a dedicated 32-byte QoreSeal seed separate from the ECDSA key
  const sealSeedHex = keccak256(toHex(new TextEncoder().encode(`payseal-kem-seed-v1|${key}`)));
  return sealKeysFromSeed(Uint8Array.from(Buffer.from(sealSeedHex.slice(2), "hex")));
}

async function accountSequence(rest: string, address: string): Promise<{ accountNumber: bigint; sequence: bigint }> {
  const res = await fetch(`${rest}/cosmos/auth/v1beta1/accounts/${address}`);
  if (res.status === 404) {
    throw new Error(`${address} does not exist on chain yet: fund it at https://dashboard.qorechain.io/faucet`);
  }
  if (!res.ok) throw new Error(`account query failed: HTTP ${res.status}`);
  const body = (await res.json()) as { account?: Record<string, unknown> };
  const acc = (body.account?.base_account ?? body.account ?? {}) as Record<string, string>;
  return { accountNumber: BigInt(acc.account_number ?? "0"), sequence: BigInt(acc.sequence ?? "0") };
}

const FEE = { amount: [{ denom: "uqor", amount: "100000" }], gas: "800000" };

async function broadcast(
  acc: UnifiedAccount,
  mode: "hybrid" | "classical",
  messages: Parameters<EthNativeSigner["sign"]>[0]["messages"],
): Promise<string> {
  const net = network();
  const { accountNumber, sequence } = await accountSequence(net.rest, acc.cosmos);
  const signer = new EthNativeSigner(acc, { signMode: mode, rest: net.rest });
  const transport = await StargateClient.connect(net.rpc);
  try {
    const res = await signer.signAndBroadcast(transport, {
      chainId: net.chainId,
      accountNumber,
      sequence,
      fee: FEE,
      messages,
    });
    return res.transactionHash;
  } finally {
    transport.disconnect();
  }
}

async function status(): Promise<void> {
  const net = network();
  const acc = await account();
  console.log(`network:  ${net.chainId}`);
  console.log(`account:  ${acc.evm}  (${acc.cosmos})`);

  const pqc = await fetchPqcStatus({ rest: net.rest, address: acc.cosmos });
  const mine = pqc.registered ? isRegisteredPqcKey(pqc, acc.pqc.publicKey) : false;
  console.log(
    `PQC key:  ${pqc.registered ? (mine === false ? "registered, but NOT this key" : "registered (ML-DSA-87)") : "not registered (run: pnpm window register)"}`,
  );

  try {
    const kem = await fetchKemKey({ rest: net.rest, address: acc.cosmos });
    console.log(
      `KEM key:  ${kem ? "registered (ML-KEM-1024 on QoreSeal registry)" : "not registered (run: pnpm window register-kem)"}`,
    );
  } catch {
    console.log("KEM key:  unable to query /qorechain/pqc/v1/kem");
  }

  const w = await evmWindowStatus({ rest: net.rest, address: acc.cosmos });
  if (!w.found) {
    console.log("window:   none (run: pnpm window open)");
  } else {
    const scope = w.nativeOnly
      ? "native-only"
      : w.allowedTargets && w.allowedTargets.length > 0
        ? `scoped (${w.allowedTargets.join(", ")})`
        : "unscoped (deploy-ready)";
    console.log(
      `window:   ${w.live ? "live" : "not usable"} [${scope}]; ${w.remainingBlocks} blocks, ${w.remainingTxs} txs, ${w.remainingValue} uqor left`,
    );
  }
}

async function register(): Promise<void> {
  const net = network();
  const acc = await account();
  const pqc = await fetchPqcStatus({ rest: net.rest, address: acc.cosmos });
  if (pqc.registered) {
    console.log("The account already has a PQC key; nothing to do.");
    return;
  }
  const proofOfPossession = signProofOfPossession({ chainId: net.chainId, account: acc.cosmos, keypair: acc.pqc });
  const msg = buildRegisterPqcKeyMsg(acc.cosmos, { pqcKeypair: acc.pqc, proofOfPossession });
  console.log(`registered ML-DSA-87: ${await broadcast(acc, "classical", [msg])}`);
}

async function registerKem(): Promise<void> {
  const acc = await account();
  const sealKeys = deriveLocalSealKeys();
  const msg = buildRegisterKemKeyMessage({
    sender: acc.cosmos,
    mlkemPublicKey: sealKeys.mlkemPublicKey,
  });
  const txHash = await broadcast(acc, "hybrid", [msg as unknown as Parameters<EthNativeSigner["sign"]>[0]["messages"][0]]);
  console.log(`registered ML-KEM-1024 (QoreSeal): ${txHash}`);
}

async function open(): Promise<void> {
  const acc = await account();
  const blocks = BigInt(process.env.QORE_WINDOW_BLOCKS ?? "600");
  const maxTxs = BigInt(process.env.QORE_WINDOW_TXS ?? "10");
  const perTx = evmWindowCost({ gas: 4_000_000n, maxFeePerGas: 250_000_000_000n });
  const maxValue = BigInt(process.env.QORE_WINDOW_MAX_UQOR ?? (perTx * maxTxs).toString());
  const msg = openEvmWindowMsg({ sender: acc.cosmos, blocks, maxTxs, maxValue });
  console.log(`opened unscoped deploy window: ${await broadcast(acc, "hybrid", [msg])}`);
  console.log(`window: ${blocks} blocks, ${maxTxs} txs, ${maxValue} uqor (value plus fees)`);
  console.log("Wait ~10 seconds before deploying so the nonce settles.");
}

async function openScoped(): Promise<void> {
  const targetsArg = process.argv[3];
  if (!targetsArg) {
    throw new Error("Pass comma-separated contract addresses: pnpm window open-scoped 0xAddr1,0xAddr2");
  }
  const allowedTargets = targetsArg
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const acc = await account();
  const blocks = BigInt(process.env.QORE_WINDOW_BLOCKS ?? "600");
  const maxTxs = BigInt(process.env.QORE_WINDOW_TXS ?? "10");
  const perTx = evmWindowCost({ gas: 2_000_000n, maxFeePerGas: 250_000_000_000n });
  const maxValue = BigInt(process.env.QORE_WINDOW_MAX_UQOR ?? (perTx * maxTxs).toString());
  const msg = openEvmWindowMsg({ sender: acc.cosmos, blocks, maxTxs, maxValue, allowedTargets });
  console.log(`opened SCOPED operational window: ${await broadcast(acc, "hybrid", [msg])}`);
  console.log(`allowedTargets: ${allowedTargets.join(", ")}`);
}

async function close(): Promise<void> {
  const acc = await account();
  const msg = closeEvmWindowMsg(acc.cosmos);
  console.log(`closed EVM window: ${await broadcast(acc, "hybrid", [msg])}`);
}

async function recoveryCode(): Promise<void> {
  console.log(generatePqcRecoveryCode());
  console.log("Put it in .env as QORE_PQC_RECOVERY_CODE and keep a copy apart from PRIVATE_KEY.");
}

const commands: Record<string, () => Promise<void>> = {
  status,
  register,
  "register-kem": registerKem,
  open,
  "open-scoped": openScoped,
  close,
  "recovery-code": recoveryCode,
};

const cmd = process.argv[2] ?? "status";
const run = commands[cmd];
if (!run) {
  console.error(`Unknown command "${cmd}". Use: status | register | register-kem | open | open-scoped | close | recovery-code`);
  process.exit(1);
}
run().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
