import { classifyEvmWindowRejection, toQorAddress } from "@qorechain/evm";
import { openEvmWindowMsg, qorechainRegistry } from "@qorechain/sdk";
import { encodeFunctionData, formatEther, formatUnits, keccak256, parseEther, parseUnits, toHex, type Address } from "viem";
import { PAYSEAL_CONFIDENTIAL_PAY_ABI, PAYSEAL_DEPLOYMENTS } from "../contracts/paysealConfig.js";

export interface FriendlyWalletError {
  title: string;
  summary: string;
  steps: string[];
  rawDetails?: string;
  actionUrl?: string;
  actionLabel?: string;
}

export function formatQoreWalletError(err: unknown): FriendlyWalletError {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message?: unknown }).message || "")
        : String(err || "");
  const lower = raw.toLowerCase();

  // 1. QoreX Coin 118 (Native-only) vs Coin 60 (Ethereum/EVM) account mismatch
  if (lower.includes("coin 118") || lower.includes("coin 60") || lower.includes("ethereum account")) {
    return {
      title: "Switch to an Ethereum (Coin 60) Account in QoreX",
      summary:
        "Your currently selected QoreX account is a Cosmos Native-only key (coin 118) and cannot send transactions on QoreChain's EVM lane.",
      steps: [
        "Open your QoreX wallet extension and click Your accounts.",
        'Select "Add an Ethereum account (coin 60)" and switch to it.',
        "Send it a little QOR (or grab test QOR from the Diana Faucet).",
        "Reconnect your wallet here and click Pay Now again.",
      ],
      actionUrl: "https://dashboard.qorechain.io/faucet",
      actionLabel: "Open QoreChain Diana Faucet",
    };
  }

  // 2. QoreChain PQC Key / EVM Authorisation Window checks
  const windowIssue = classifyEvmWindowRejection(err);
  if (windowIssue === "no-pqc-key" || lower.includes("no pqc key") || lower.includes("pqc key")) {
    return {
      title: "Register Your Post-Quantum (ML-DSA-87) Key First",
      summary:
        "QoreChain requires every EVM account to have a registered ML-DSA-87 post-quantum key before sending transactions.",
      steps: [
        "Open QoreX and go to your account's Post-Quantum Security settings.",
        "Register your ML-DSA-87 key (one-time setup).",
        "Wait ~10 seconds, then click Pay Now again.",
      ],
    };
  }

  if (
    windowIssue === "no-window" ||
    windowIssue === "exhausted" ||
    lower.includes("evm window") ||
    lower.includes("authorisation window")
  ) {
    return {
      title: "Open a QoreChain EVM Authorisation Window",
      summary:
        "Your EVM Authorisation Window is closed, expired, or does not allow this target contract.",
      steps: [
        "Confirm MetaMask is using account 0x930a...5fc9 (or whichever account has an active EVM window).",
        "If paying with fUSD/fETH/fBTC, ensure your window allows that Fest token contract or is unscoped.",
        "Open a fresh EVM Window and wait ~10 seconds, then click Pay Now again.",
      ],
      rawDetails: raw,
    };
  }

  // 3. Insufficient funds
  if (lower.includes("insufficient funds") || lower.includes("insufficient balance")) {
    return {
      title: "Insufficient Balance for Payment & Gas",
      summary:
        "Your Coin 60 QoreChain account does not have enough QOR or Fest tokens to cover this payment and network gas.",
      steps: [
        "Open the QoreChain Diana Testnet Faucet to claim free test QOR and Fest tokens.",
        "Wait a few seconds for your balance to update, then try again.",
      ],
      actionUrl: "https://dashboard.qorechain.io/faucet",
      actionLabel: "Get Test Tokens at Faucet",
    };
  }

  // 4. User cancelled in wallet
  if (lower.includes("user rejected") || lower.includes("rejected the request") || lower.includes("4001")) {
    return {
      title: "Transaction Cancelled",
      summary: "You cancelled the payment request in your wallet. No funds were sent.",
      steps: ["Click Pay Now whenever you are ready to try again."],
    };
  }

  // Fallback
  return {
    title: "Could Not Complete Wallet Payment",
    summary: raw || "The wallet could not send this transaction.",
    steps: [
      "Ensure QoreX or MetaMask is unlocked and switched to QoreChain Diana Testnet (Chain ID 9800).",
      "Ensure you are using an Ethereum (Coin 60) account with an open EVM Authorisation Window.",
    ],
  };
}

const FEST_TOKEN_CONFIG: Record<string, { address: Address; decimals: number }> = {
  fUSD: { address: "0x97143B771D34ddb9130b807b135Ae675A5a963CA", decimals: 6 },
  fETH: { address: "0x02292293c13880a26242690eb70a0e42B8E91c28", decimals: 18 },
  fBTC: { address: "0x4604e7E45b2ecdbfbDc157103f5B2b62cb16451A", decimals: 8 },
};

const ERC20_TRANSFER_ABI = [
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

type Eip1193Provider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
};

const MAX_QORE_TX_GAS = 25_000_000n; // QoreChain enforces a 30,000,000 per-transaction gas cap

async function estimateCappedGas(
  provider: Eip1193Provider,
  tx: { from: `0x${string}`; to: Address; value?: `0x${string}`; data?: `0x${string}` },
  fallbackGas: bigint,
): Promise<`0x${string}`> {
  try {
    const estHex = (await provider.request({
      method: "eth_estimateGas",
      params: [tx],
    })) as string;
    const est = BigInt(estHex);
    const buffered = (est * 125n) / 100n;
    const capped = buffered > MAX_QORE_TX_GAS ? MAX_QORE_TX_GAS : buffered;
    return toHex(capped);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes("revert") || msg.toLowerCase().includes("execution reverted")) {
      throw err;
    }
    return toHex(fallbackGas);
  }
}

export async function sendQoreChainPayment(params: {
  connector?: { getProvider?: () => Promise<unknown> };
  payoutAddress: Address;
  amountDisplay: string;
  tokenSymbol: string;
  commitmentHash?: `0x${string}`;
  envelopeSummary?: string;
  onStatus?: (msg: string) => void;
}): Promise<{ txHash: `0x${string}`; fromAddress: `0x${string}` }> {
  params.onStatus?.("Connecting to wallet provider...");
  let provider: Eip1193Provider | undefined;

  if (params.connector && typeof params.connector.getProvider === "function") {
    try {
      provider = (await params.connector.getProvider()) as Eip1193Provider | undefined;
    } catch (err) {
      console.warn("[PaySeal WalletPay] connector.getProvider failed, falling back:", err);
    }
  }

  if (!provider && typeof window !== "undefined") {
    const w = window as unknown as {
      qorex?: { ethereum?: Eip1193Provider; evm?: Eip1193Provider };
      ethereum?: Eip1193Provider;
    };
    provider = w.qorex?.ethereum || w.qorex?.evm || w.ethereum;
  }

  if (!provider || typeof provider.request !== "function") {
    throw new Error(
      "No active EVM wallet detected in this browser. Make sure QoreX or MetaMask is unlocked and enabled.",
    );
  }

  params.onStatus?.("Requesting account authorization in wallet...");
  const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[] | undefined;
  const from = accounts?.[0] as `0x${string}` | undefined;
  if (!from) {
    throw new Error("No wallet account authorized. Please unlock your wallet and try again.");
  }

  const cleanAmount = String(params.amountDisplay || "0").trim();
  let txHash: string;

  if (params.tokenSymbol === "QOR") {
    const valueWei = parseEther(cleanAmount);
    if (valueWei <= 0n) throw new Error("Payment amount must be greater than 0.");

    const zeroAddr = "0x0000000000000000000000000000000000000000" as Address;
    const payContract = PAYSEAL_DEPLOYMENTS.PaySealConfidentialPay;

    if (payContract && payContract !== zeroAddr) {
      // Route directly through our deployed PaySealConfidentialPay smart contract on Diana Testnet (9800)!
      const baseSummary = params.envelopeSummary || `payseal:${params.payoutAddress}:${cleanAmount}QOR`;
      const envText =
        params.commitmentHash && params.commitmentHash.startsWith("0x")
          ? `${params.commitmentHash}|${baseSummary}`
          : baseSummary;
      // Contract checks keccak256(bytes(qoresealEnvelope)) == envelopeHash
      const envHash = keccak256(toHex(new TextEncoder().encode(envText)));

      const data = encodeFunctionData({
        abi: PAYSEAL_CONFIDENTIAL_PAY_ABI,
        functionName: "sendDirectConfidentialPayment",
        args: [
          params.payoutAddress,
          zeroAddr,
          zeroAddr, // address(0) = native QOR
          valueWei,
          1, // Freelance / Invoice category
          envHash,
          envText,
        ],
      });

      const txParams = {
        from,
        to: payContract,
        value: toHex(valueWei),
        data,
      };
      const gas = await estimateCappedGas(provider, txParams, 500_000n);

      params.onStatus?.(
        `Please confirm sending ${cleanAmount} QOR via PaySealConfidentialPay (${payContract.slice(0, 8)}...) in your wallet...`,
      );
      txHash = (await provider.request({
        method: "eth_sendTransaction",
        params: [{ ...txParams, gas }],
      })) as string;
    } else {
      const txParams = {
        from,
        to: params.payoutAddress,
        value: toHex(valueWei),
      };
      const gas = await estimateCappedGas(provider, txParams, 21_000n);

      params.onStatus?.(`Please confirm sending ${cleanAmount} QOR in your wallet popup...`);
      txHash = (await provider.request({
        method: "eth_sendTransaction",
        params: [{ ...txParams, gas }],
      })) as string;
    }
  } else {
    const tokenCfg = FEST_TOKEN_CONFIG[params.tokenSymbol];
    if (!tokenCfg) throw new Error(`Unsupported token: ${params.tokenSymbol}`);
    const units = parseUnits(cleanAmount, tokenCfg.decimals);
    if (units <= 0n) throw new Error("Payment amount must be greater than 0.");

    const data = encodeFunctionData({
      abi: ERC20_TRANSFER_ABI,
      functionName: "transfer",
      args: [params.payoutAddress, units],
    });

    const txParams = {
      from,
      to: tokenCfg.address,
      data,
    };
    const gas = await estimateCappedGas(provider, txParams, 120_000n);

    params.onStatus?.(`Please confirm sending ${cleanAmount} ${params.tokenSymbol} in your wallet popup...`);
    txHash = (await provider.request({
      method: "eth_sendTransaction",
      params: [{ ...txParams, gas }],
    })) as string;
  }

  if (!txHash || typeof txHash !== "string") {
    throw new Error("Wallet did not return a transaction hash.");
  }

  return { txHash: txHash as `0x${string}`, fromAddress: from };
}

/**
 * Executes a real 1-transaction confidential batch payroll through our deployed
 * PaySealConfidentialPay.executeConfidentialPayroll(...) smart contract on Diana Testnet (9800).
 */
export async function sendQoreBatchPayroll(params: {
  connector?: { getProvider?: () => Promise<unknown> };
  tokenSymbol: string;
  auditorAddress?: Address;
  periodLabel: string;
  legs: {
    recipient: Address;
    amountDisplay: string;
    envelopeHash: `0x${string}`;
    qoresealEnvelope: string;
  }[];
  onStatus?: (msg: string) => void;
}): Promise<{ txHash: `0x${string}`; fromAddress: `0x${string}` }> {
  const zeroAddr = "0x0000000000000000000000000000000000000000" as Address;
  const payContract = PAYSEAL_DEPLOYMENTS.PaySealConfidentialPay;
  if (!payContract || payContract === zeroAddr) {
    throw new Error("PaySealConfidentialPay contract is not configured.");
  }

  let provider: Eip1193Provider | undefined;
  if (params.connector && typeof params.connector.getProvider === "function") {
    try {
      provider = (await params.connector.getProvider()) as Eip1193Provider | undefined;
    } catch {
      // fallback below
    }
  }
  if (!provider && typeof window !== "undefined") {
    const w = window as unknown as {
      qorex?: { ethereum?: Eip1193Provider; evm?: Eip1193Provider };
      ethereum?: Eip1193Provider;
    };
    provider = w.qorex?.ethereum || w.qorex?.evm || w.ethereum;
  }
  if (!provider || typeof provider.request !== "function") {
    throw new Error("No active EVM wallet detected. Connect MetaMask or QoreX (Coin 60) first.");
  }

  params.onStatus?.("Requesting EVM wallet account...");
  const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[] | undefined;
  const from = accounts?.[0] as `0x${string}` | undefined;
  if (!from) throw new Error("No authorized EVM wallet account found.");

  const isNativeQor = params.tokenSymbol === "QOR";
  const tokenCfg = isNativeQor ? null : FEST_TOKEN_CONFIG[params.tokenSymbol];
  if (!isNativeQor && !tokenCfg) {
    throw new Error(`Unsupported payroll token: ${params.tokenSymbol}`);
  }

  let associatedQorAddress = "(unavailable)";
  try {
    associatedQorAddress = toQorAddress(from);
  } catch {
    // ignore conversion error
  }

  try {
    let rawBalance = 0n;
    let formattedBalance = "0";
    if (isNativeQor) {
      const balHex = (await provider.request({
        method: "eth_getBalance",
        params: [from, "latest"],
      })) as string;
      rawBalance = BigInt(balHex || "0x0");
      formattedBalance = formatEther(rawBalance);
    } else if (tokenCfg) {
      const balData = encodeFunctionData({
        abi: [
          {
            name: "balanceOf",
            type: "function",
            stateMutability: "view",
            inputs: [{ name: "account", type: "address" }],
            outputs: [{ name: "", type: "uint256" }],
          },
        ] as const,
        functionName: "balanceOf",
        args: [from],
      });
      const balHex = (await provider.request({
        method: "eth_call",
        params: [{ to: tokenCfg.address, data: balData }, "latest"],
      })) as string;
      rawBalance = BigInt(balHex || "0x0");
      formattedBalance = formatUnits(rawBalance, tokenCfg.decimals);
    }

    console.info("[PaySeal 1-Tx Batch Payroll] Connected Accounts & Balance", {
      evmAddress: from,
      qorAddress: associatedQorAddress,
      tokenSymbol: params.tokenSymbol,
      balance: `${formattedBalance} ${params.tokenSymbol}`,
      rawBalance: rawBalance.toString(),
    });
  } catch (balErr) {
    console.info("[PaySeal 1-Tx Batch Payroll] Connected Accounts (balance lookup failed)", {
      evmAddress: from,
      qorAddress: associatedQorAddress,
      tokenSymbol: params.tokenSymbol,
      error: balErr instanceof Error ? balErr.message : String(balErr),
    });
  }

  let totalValueWei = 0n;
  let totalTokenUnits = 0n;
  const encodedLegs = params.legs.map((leg) => {
    const amt = isNativeQor
      ? parseEther(String(leg.amountDisplay || "0").trim())
      : parseUnits(String(leg.amountDisplay || "0").trim(), tokenCfg!.decimals);
    if (amt <= 0n) throw new Error("Every payroll recipient must have an amount greater than 0.");
    if (isNativeQor) {
      totalValueWei += amt;
    } else {
      totalTokenUnits += amt;
    }
    return {
      recipient: leg.recipient,
      amount: amt,
      envelopeHash: leg.envelopeHash,
      qoresealEnvelope: leg.qoresealEnvelope.slice(0, 180),
    };
  });

  if (!isNativeQor && tokenCfg) {
    const approveData = encodeFunctionData({
      abi: [
        {
          name: "approve",
          type: "function",
          stateMutability: "nonpayable",
          inputs: [
            { name: "spender", type: "address" },
            { name: "amount", type: "uint256" },
          ],
          outputs: [{ name: "", type: "bool" }],
        },
      ] as const,
      functionName: "approve",
      args: [payContract, totalTokenUnits],
    });
    const approveTx = {
      from,
      to: tokenCfg.address,
      data: approveData,
    };
    const approveGas = await estimateCappedGas(provider, approveTx, 120_000n);
    params.onStatus?.(
      `Step 1/2: Approve ${params.tokenSymbol} spending for PaySealConfidentialPay in your EVM wallet...`,
    );
    await provider.request({
      method: "eth_sendTransaction",
      params: [{ ...approveTx, gas: approveGas }],
    });
  }

  const data = encodeFunctionData({
    abi: PAYSEAL_CONFIDENTIAL_PAY_ABI,
    functionName: "executeConfidentialPayroll",
    args: [
      isNativeQor ? zeroAddr : tokenCfg!.address,
      params.auditorAddress || zeroAddr,
      params.periodLabel,
      encodedLegs,
    ],
  });

  const payrollTx = {
    from,
    to: payContract,
    ...(isNativeQor ? { value: toHex(totalValueWei) } : {}),
    data,
  };
  const payrollGas = await estimateCappedGas(provider, payrollTx, 800_000n);

  params.onStatus?.(
    `Confirm 1-Tx Batch Payroll (${params.legs.length} recipients) in your EVM wallet...`,
  );

  const txHash = (await provider.request({
    method: "eth_sendTransaction",
    params: [{ ...payrollTx, gas: payrollGas }],
  })) as string;

  if (!txHash || typeof txHash !== "string") {
    throw new Error("Wallet did not return a transaction hash.");
  }

  return { txHash: txHash as `0x${string}`, fromAddress: from };
}

// =========================
// QOREX NATIVE LANE (COSMOS BANK MsgSend WITH HYBRID ML-DSA-87!)
// Works with BOTH Coin 118 and Coin 60 accounts inside QoreX Chrome Extension!
// =========================

const NATIVE_DENOMS: Record<string, { denom: string; decimals: number }> = {
  QOR: { denom: "uqor", decimals: 6 },
  fUSD: { denom: "erc20:0x97143B771D34ddb9130b807b135Ae675A5a963CA", decimals: 6 },
  fETH: { denom: "erc20:0x02292293c13880a26242690eb70a0e42B8E91c28", decimals: 18 },
  fBTC: { denom: "erc20:0x4604e7E45b2ecdbfbDc157103f5B2b62cb16451A", decimals: 8 },
};

function writeVarint(value: number): number[] {
  const out: number[] = [];
  let v = value >>> 0;
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
  return out;
}

function encodeLengthDelimitedField(fieldNumber: number, payload: Uint8Array): Uint8Array {
  const tag = writeVarint((fieldNumber << 3) | 2);
  const len = writeVarint(payload.length);
  const out = new Uint8Array(tag.length + len.length + payload.length);
  out.set(tag, 0);
  out.set(len, tag.length);
  out.set(payload, tag.length + len.length);
  return out;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/**
 * Proto3 encoder for /cosmos.bank.v1beta1.MsgSend
 * message MsgSend {
 *   string from_address = 1;
 *   string to_address = 2;
 *   repeated Coin amount = 3; // Coin { string denom = 1; string amount = 2; }
 * }
 */
function encodeCosmosMsgSend(fromAddress: string, toAddress: string, denom: string, amount: string): Uint8Array {
  const enc = new TextEncoder();
  const coinBytes = concatBytes([
    encodeLengthDelimitedField(1, enc.encode(denom)),
    encodeLengthDelimitedField(2, enc.encode(amount)),
  ]);
  return concatBytes([
    encodeLengthDelimitedField(1, enc.encode(fromAddress)),
    encodeLengthDelimitedField(2, enc.encode(toAddress)),
    encodeLengthDelimitedField(3, coinBytes),
  ]);
}

export function resolveQorBech32Payout(rawAddress: string): string {
  const trimmed = rawAddress.trim();
  if (trimmed.startsWith("qor1")) return trimmed;
  if (trimmed.startsWith("0x") && trimmed.length === 42) {
    return toQorAddress(trimmed as Address);
  }
  throw new Error("Invalid payout address. Must be a QoreChain qor1... or 0x... address.");
}

export async function sendQoreNativePayment(params: {
  payoutAddress: string;
  amountDisplay: string;
  tokenSymbol: string;
  memo?: string;
  chainId?: string;
  onStatus?: (msg: string) => void;
}): Promise<{ txHash: string; fromQorAddress: string; shield: string }> {
  const chainId = params.chainId || "qorechain-diana";
  const w = typeof window !== "undefined"
    ? (window as unknown as {
      qorex?: {
        native?: {
          capabilities?: readonly string[];
          enable: (chainId: string) => Promise<void | null>;
          getKey: (chainId: string) => Promise<{ bech32Address: string }>;
          signAndBroadcast: (req: {
            chainId: string;
            messages: { typeUrl: string; value: Uint8Array }[];
            memo?: string;
            gasLimit?: number;
          }) => Promise<{ txHash: string; code: number; shield?: string }>;
        };
      };
    })
    : undefined;

  const qorexNative = w?.qorex?.native;
  if (!qorexNative) {
    throw new Error(
      "QoreX Chrome Extension not detected. Install or unlock QoreX to send on the Native QoreChain lane.",
    );
  }

  params.onStatus?.("Connecting to QoreX Native wallet (qorechain-diana)...");
  await qorexNative.enable(chainId);
  const key = await qorexNative.getKey(chainId);
  const fromQor = key.bech32Address;

  const toQor = resolveQorBech32Payout(params.payoutAddress);
  const denomCfg = NATIVE_DENOMS[params.tokenSymbol] || NATIVE_DENOMS.QOR;
  const baseUnits = parseUnits(String(params.amountDisplay || "0").trim(), denomCfg.decimals);
  if (baseUnits <= 0n) {
    throw new Error("Payment amount must be greater than 0.");
  }

  const msgBytes = encodeCosmosMsgSend(fromQor, toQor, denomCfg.denom, baseUnits.toString());

  params.onStatus?.(
    `Confirm sending ${params.amountDisplay} ${params.tokenSymbol} (Hybrid ML-DSA-87) in QoreX...`,
  );

  const result = await qorexNative.signAndBroadcast({
    chainId,
    messages: [
      {
        typeUrl: "/cosmos.bank.v1beta1.MsgSend",
        value: msgBytes,
      },
    ],
    memo: (params.memo || "PaySeal Confidential Payment").slice(0, 200),
    gasLimit: 400000,
  });

  if (result.code !== 0) {
    throw new Error(`QoreChain native transaction failed with code ${result.code}.`);
  }

  return {
    txHash: result.txHash,
    fromQorAddress: fromQor,
    shield: result.shield || "shielded",
  };
}

/**
 * Opens a QoreChain Scoped EVM Authorisation Window directly from the browser
 * via QoreX Extension (hybrid secp256k1 + ML-DSA-87 signed MsgOpenEVMWindow).
 */
export async function openScopedEvmWindowViaQoreX(params?: {
  allowedTargets?: string[];
  blocks?: bigint;
  maxTxs?: bigint;
  maxValueUqor?: bigint;
  chainId?: string;
  onStatus?: (msg: string) => void;
}): Promise<{ txHash: string; qorAddress: string; blocks: bigint }> {
  const chainId = params?.chainId || "qorechain-diana";
  const w = typeof window !== "undefined"
    ? (window as unknown as {
        qorex?: {
          native?: {
            enable: (chainId: string) => Promise<void | null>;
            getKey: (chainId: string) => Promise<{ bech32Address: string }>;
            signAndBroadcast: (req: {
              chainId: string;
              messages: { typeUrl: string; value: Uint8Array }[];
              memo?: string;
              gasLimit?: number;
            }) => Promise<{ txHash: string; code: number; shield?: string }>;
          };
        };
      })
    : undefined;

  const qorexNative = w?.qorex?.native;
  if (!qorexNative) {
    throw new Error(
      "QoreX Chrome Extension is required to sign an ML-DSA-87 EVM Authorisation Window in the browser.",
    );
  }

  params?.onStatus?.("Connecting to QoreX to open your EVM Authorisation Window...");
  await qorexNative.enable(chainId);
  const key = await qorexNative.getKey(chainId);
  const fromQor = key.bech32Address;

  const blocks = params?.blocks ?? 17280n; // ~6 hours on Diana Testnet
  const maxTxs = params?.maxTxs ?? 50n;
  const maxValue = params?.maxValueUqor ?? 50_000_000n; // 50 QOR (value + gas)
  const zeroAddr = "0x0000000000000000000000000000000000000000";
  const defaultTargets = [
    PAYSEAL_DEPLOYMENTS.PaySealConfidentialPay,
    PAYSEAL_DEPLOYMENTS.PaySealKeyDirectory,
    FEST_TOKEN_CONFIG.fUSD.address,
    FEST_TOKEN_CONFIG.fETH.address,
    FEST_TOKEN_CONFIG.fBTC.address,
  ].filter((a) => a && a !== zeroAddr);

  const msg = openEvmWindowMsg({
    sender: fromQor,
    blocks,
    maxTxs,
    maxValue,
    allowedTargets: params?.allowedTargets ?? defaultTargets,
  });

  const registry = qorechainRegistry();
  const encodedValue = registry.encode(msg);

  params?.onStatus?.("Confirm opening your 6-hour Scoped EVM Window in QoreX (ML-DSA-87)...");
  const result = await qorexNative.signAndBroadcast({
    chainId,
    messages: [{ typeUrl: msg.typeUrl, value: encodedValue }],
    memo: "PaySeal Scoped EVM Window",
    gasLimit: 400000,
  });

  if (result.code !== 0) {
    throw new Error(`Opening EVM window failed with code ${result.code}.`);
  }

  return { txHash: result.txHash, qorAddress: fromQor, blocks };
}
