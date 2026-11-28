import type { Address } from "viem";

export const QORE_TESTNET_CHAIN_ID = 9800;
export const QORE_CHAIN_ID_STRING = "qorechain-diana";

export const FEST_TOKENS = [
  {
    symbol: "QOR",
    name: "QoreChain Native QOR",
    address: "0x0000000000000000000000000000000000000000" as Address,
    decimals: 18,
    isNative: true,
  },
  {
    symbol: "fUSD",
    name: "FestUSD (Testnet Stablecoin)",
    address: "0x97143B771D34ddb9130b807b135Ae675A5a963CA" as Address,
    decimals: 6,
    isNative: false,
  },
  {
    symbol: "fETH",
    name: "FestETH",
    address: "0x02292293c13880a26242690eb70a0e42B8E91c28" as Address,
    decimals: 18,
    isNative: false,
  },
  {
    symbol: "fBTC",
    name: "FestBTC",
    address: "0x4604e7E45b2ecdbfbDc157103f5B2b62cb16451A" as Address,
    decimals: 8,
    isNative: false,
  },
] as const;

export const PAYMENT_CATEGORIES = [
  { id: 0, label: "Personal (Rent, Bill Split, Remittance)" },
  { id: 1, label: "Freelance & Creator Invoice" },
  { id: 2, label: "Business / Vendor Invoice" },
  { id: 3, label: "Team Payroll & Contributor Pay" },
  { id: 4, label: "Grant / Scholarship / Bounty" },
] as const;

// Updated automatically by `pnpm run export:frontend` after deploying to qorechainTestnet (9800)
export const PAYSEAL_DEPLOYMENTS = {
  chainId: 9800,
  PaySealKeyDirectory: "0xbca1d30c6aaccd57029aaeb028642551ce6dc7df" as Address,
  PaySealConfidentialPay: "0x453ecae4dacfdd3dca221044b89c31a5441a270e" as Address,
};

export const PAYSEAL_KEY_DIRECTORY_ABI = [
  {
    type: "function",
    name: "registerRecipientCard",
    stateMutability: "nonpayable",
    inputs: [
      { name: "mlkemPubkeyHash", type: "bytes32" },
      { name: "x25519Pubkey", type: "bytes32" },
      { name: "handle", type: "string" },
      { name: "recipientCardJson", type: "string" },
      { name: "mldsaSignature", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "resolveHandle",
    stateMutability: "view",
    inputs: [{ name: "handle", type: "string" }],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "isHybridAccountReady",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

export const PAYSEAL_CONFIDENTIAL_PAY_ABI = [
  {
    type: "function",
    name: "createInvoice",
    stateMutability: "nonpayable",
    inputs: [
      { name: "payer", type: "address" },
      { name: "auditor", type: "address" },
      { name: "token", type: "address" },
      { name: "amount", type: "uint256" },
      { name: "dueDate", type: "uint64" },
      { name: "category", type: "uint8" },
      { name: "requirePqcRelease", type: "bool" },
      { name: "envelopeHash", type: "bytes32" },
      { name: "qoresealEnvelope", type: "string" },
    ],
    outputs: [{ name: "invoiceId", type: "uint256" }],
  },
  {
    type: "function",
    name: "payInvoice",
    stateMutability: "payable",
    inputs: [{ name: "invoiceId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "sendDirectConfidentialPayment",
    stateMutability: "payable",
    inputs: [
      { name: "recipient", type: "address" },
      { name: "auditor", type: "address" },
      { name: "token", type: "address" },
      { name: "amount", type: "uint256" },
      { name: "category", type: "uint8" },
      { name: "envelopeHash", type: "bytes32" },
      { name: "qoresealEnvelope", type: "string" },
    ],
    outputs: [{ name: "invoiceId", type: "uint256" }],
  },
  {
    type: "function",
    name: "executeConfidentialPayroll",
    stateMutability: "payable",
    inputs: [
      { name: "token", type: "address" },
      { name: "auditor", type: "address" },
      { name: "periodLabel", type: "string" },
      {
        name: "legs",
        type: "tuple[]",
        components: [
          { name: "recipient", type: "address" },
          { name: "amount", type: "uint256" },
          { name: "envelopeHash", type: "bytes32" },
          { name: "qoresealEnvelope", type: "string" },
        ],
      },
    ],
    outputs: [{ name: "runId", type: "uint256" }],
  },
] as const;
