# PaySeal — Post-Quantum Confidential Invoicing, Payroll & Everyday Payments

![PaySeal Featured Banner](assets/featured-image.jpg)

> **Hackathon Category:** `Encrypted Apps` (`#BuildBeforeQDay`)  
> **Network:** QoreChain Diana Testnet (`qorechain-diana`, EVM Chain ID `9800`)  
> **License:** [Apache-2.0](LICENSE) | **Submission Kit:** [SUBMISSION.md](SUBMISSION.md) | **AI Usage Disclosure:** [AI_USAGE.md](AI_USAGE.md)

---

## 1. What Is PaySeal? (In Plain English)

On normal blockchains, every time you pay rent, split a bill with friends, send a freelance invoice, or run team payroll, your payment notes and business details are exposed forever—or encrypted with today-era math that a future quantum computer can crack (**"Harvest Now, Decrypt Later"**).

**PaySeal** lets **anyone**—freelancers, creators, friends splitting bills, landlords/tenants, and companies running payroll—send payments in `QOR`, `fUSD`, `fETH`, or `fBTC` while keeping the invoice details, pay stubs, and receipts locked inside a **post-quantum `ML-KEM-1024 + X25519` envelope** (`@qorechain/qoreseal`):

- **Everyday Personal & Freelancer Payments:** Send private payments or invoices where only the sender and recipient can read the memo, deliverables, or rent/bill-split details.
- **Optional Accountant / Tax Auditor View Keys:** Attach a quarterly view key (e.g., `2026-Q4`) to any invoice or payroll run so your accountant can decrypt and verify just that quarter's tax receipts without ever touching your wallet or funds.
- **1-Transaction Confidential Batch Payroll:** Pay an entire team in one EVM transaction where **each employee can only decrypt their own pay stub** (Alice cannot read Carol's salary), while the employer and optional accountant can decrypt all of them.
- **Quantum-Locked Invoice Escrow (`pqcVerify` + `pqcKeyStatus`):** Optional escrow mode holds funds until the payer signs an on-chain **`ML-DSA-87` post-quantum signature** verified by QoreChain's `0x...0a01` (`pqcVerify`) and `0x...0a02` (`pqcKeyStatus`) precompiles—so a stolen classical MetaMask key cannot steal escrowed funds!

---

## 2. Smart Contracts & Architecture (Hardhat 3 + `hardhat-deploy` + TypeScript)

- **[PaySealKeyDirectory.sol](contracts/PaySealKeyDirectory.sol):** On-chain directory for QoreSeal `ML-KEM-1024 + X25519` Recipient Cards & human-readable `@handles`, verified against `pqcKeyStatus` (`0x...0a02`) and `pqcVerify` (`0x...0a01`).
- **[PaySealConfidentialPay.sol](contracts/PaySealConfidentialPay.sol):** Handles confidential invoices, direct personal payments, 1-tx batch payroll, PRISM consensus epoch stamping (`0x...0c01`), and `ML-DSA-87` quantum-protected escrow releases/refunds.
- **[STARTER_SECURITY_AUDIT.md](docs/STARTER_SECURITY_AUDIT.md):** Line-by-line security audit we performed on the official starter templates before installing dependencies.

### Deployed Diana Testnet (`9800`) Addresses

| Component | Address |
| :--- | :--- |
| **Deployer Native Address (`qor1...`)** | `[FILL_AFTER_TESTNET_DEPLOY]` |
| **`PaySealKeyDirectory` Contract (`0x...`)** | `[FILL_AFTER_TESTNET_DEPLOY]` |
| **`PaySealConfidentialPay` Contract (`0x...`)** | `[FILL_AFTER_TESTNET_DEPLOY]` |

---

## 3. Quick Start (Run Tests & Web App Locally)

```bash
# 1. Install smart contract dependencies & run Hardhat 3 + QoreSeal TypeScript tests
pnpm install
pnpm run build
pnpm run test

# 2. Deploy locally with hardhat-deploy (TypeScript)
pnpm run deploy:local

# 3. Start the Wagmi + RainbowKit + QoreX + QoreSeal web app
cd frontend
pnpm install
pnpm run dev
```

### Deploying to QoreChain Diana Testnet (`9800`)
```bash
# 1. Set PRIVATE_KEY + QORE_PQC_RECOVERY_CODE (or QORE_MNEMONIC) in .env
pnpm run window status
pnpm run window register         # Register ML-DSA-87 key (once)
pnpm run window register-kem     # Register ML-KEM-1024 QoreSeal key (once)
pnpm run window open             # Open unscoped deployment window (wait ~10s)
pnpm run deploy:testnet          # Deploy PaySeal via hardhat-deploy on Chain ID 9800
pnpm run window open-scoped <PaySealKeyDirectoryAddr>,<PaySealConfidentialPayAddr>
```

---

## 4. Open-Source Libraries, Kits & Starter Templates Credited

- **Starter Templates:** `create-qorechain-dapp@0.14.0` (`hardhat` and `viem-wagmi` templates)
- **QoreChain Kits:** `@qorechain/sdk`, `@qorechain/evm`, `@qorechain/pqc`, `@qorechain/qoresign`, `@qorechain/qoreseal`, `@qorechain/handles`, `@qorechain/qorex-rainbowkit`, `@qorechain/qorex-types`, `@qorechain/react`
- **Smart Contract & Web3 Libraries:** Hardhat 3, `hardhat-deploy` v2 (`rocketh`), OpenZeppelin Contracts v5 (`ReentrancyGuard`, `SafeERC20`), Viem, Wagmi v2, RainbowKit, React, Vite.
