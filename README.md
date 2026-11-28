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

### Deployed Diana Testnet (`qorechain-diana`, Chain ID `9800`) Contracts & Proofs

| Component | Live Address / Transaction Hash | Explorer |
| :--- | :--- | :--- |
| **`PaySealKeyDirectory` Contract** | `0xbca1d30c6aaccd57029aaeb028642551ce6dc7df` | [View Contract](https://explore.qore.network/address/0xbca1d30c6aaccd57029aaeb028642551ce6dc7df) |
| **`PaySealConfidentialPay` Contract** | `0x453ecae4dacfdd3dca221044b89c31a5441a270e` | [View Contract](https://explore.qore.network/address/0x453ecae4dacfdd3dca221044b89c31a5441a270e) |
| **Deployer Native Address (`qor1...`)** | `qor1jv9qfmqgecpe4uup4crfwlgauavazh7fc2ra03` | [View Account](https://explore.qore.network/address/qor1jv9qfmqgecpe4uup4crfwlgauavazh7fc2ra03) |
| **Deployer EVM Address (`0x...`)** | `0x930a04ec08CE039aF381Ae06977D1de759D15fc9` | [View Account](https://explore.qore.network/address/0x930a04ec08CE039aF381Ae06977D1de759D15fc9) |
| **`PaySealKeyDirectory` Deploy Tx** | `0x6072afbc6b546ea9d582cc46c450ee5d9dc674a0ed1dd6a358fff91904f28615` | [View Tx](https://explore.qore.network/tx/0x6072afbc6b546ea9d582cc46c450ee5d9dc674a0ed1dd6a358fff91904f28615) |
| **`PaySealConfidentialPay` Deploy Tx** | `0xe7bd2841869197340a6256722180ffd8e731298aaf571d34d49394afef4296cd` | [View Tx](https://explore.qore.network/tx/0xe7bd2841869197340a6256722180ffd8e731298aaf571d34d49394afef4296cd) |
| **`ML-DSA-87` Key Registration Tx** | `F73AF788E597F48EEE0EDB2A2DCA141457BED1E160818D4EF3F1276E976156D9` | [View Tx](https://explore.qore.network/tx/F73AF788E597F48EEE0EDB2A2DCA141457BED1E160818D4EF3F1276E976156D9) |
| **Scoped Operational EVM Window Tx** | `9F5B32B5EF1695131D9F2052F42A46726F36C9484C692370D9BC8AC99BCE391F` | [View Tx](https://explore.qore.network/tx/9F5B32B5EF1695131D9F2052F42A46726F36C9484C692370D9BC8AC99BCE391F) |

---

## 3. Quick Start (Contracts, Backend & Web App Locally)

```bash
# 1. Smart contracts (Hardhat 3 + hardhat-deploy + QoreSeal tests)
pnpm install
pnpm run build
pnpm run test
pnpm run deploy:local

# 2. Zero-Knowledge Backend (Node 24 + Fastify 5 + Drizzle + PostgreSQL + BullMQ + Scalar + Handlebars)
cd backend
cp .env.example .env            # Point DATABASE_URL & REDIS_URL to your local Postgres & Redis
pnpm install
pnpm run db:push                # Push Drizzle schema to PostgreSQL
pnpm run db:seed                # Seed Alice (Employer), Bob (Freelancer/Employee) & Carol (CPA)
pnpm run dev                    # API: :4000 | Scalar Docs: /docs | BullMQ UI: /admin/queues

# 3. Full SaaS Frontend (Marketing Home Page + Multi-Role Dashboard)
cd ../frontend
pnpm install
pnpm run dev                    # Opens on http://localhost:5173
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
- **Smart Contract & Web3 Libraries:** Hardhat 3, `hardhat-deploy` v2 (`rocketh`), OpenZeppelin Contracts v5 (`ReentrancyGuard`, `SafeERC20`), Viem, Wagmi v2, RainbowKit, React, React Router, Lucide React, Vite.
- **Backend Libraries:** Fastify 5, `fastify-type-provider-zod`, `@fastify/swagger`, `@scalar/fastify-api-reference`, Drizzle ORM, PostgreSQL, BullMQ, `@bull-board/fastify`, Handlebars, Nodemailer (Resend SMTP mode).
