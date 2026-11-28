# PaySeal — Build Before Q-Day Submission Kit

Use this file to copy-paste every field directly into your project submission form at `https://build.qorechain.io`.

---

## 1. Project Form Fields (Copy & Paste)

- **Project Name:** `PaySeal`
- **Short Tagline (Plain Text — 99 chars, max 120):**
```text
Post-quantum confidential invoicing, 1-tx payroll & private payments on QoreChain with ML-KEM-1024.
```
- **Category:** `Encrypted Apps` *(Team size: 1–4)*
- **Featured Image:** Upload `assets/featured-image.png`
- **License:** `Apache-2.0` *(included in `LICENSE`)*
- **Special Awards to Tick on Form:**
  - [x] **Best AI-Native Build** *(supported by `AI_USAGE.md`)*
  - [x] **Regional Award** *(select your country on the form)*
  - [x] **People's Choice** *(eligible automatically)*
  - [x] **Top-Quality Awards** *(eligible automatically)*

---

## 2. Full Project Description (Plain Text — Ready to Copy & Paste)

```text
THE PROBLEM
On today's public blockchains, paying rent, splitting dinner with friends, invoicing a freelance client, or running company payroll exposes sensitive business and personal details forever. Worse, even if someone encrypts payment memos with classical encryption today, an attacker can save that on-chain ciphertext and crack it once quantum computers arrive ("Harvest Now, Decrypt Later").

WHAT PAYSEAL DOES
PaySeal is a quantum-safe confidential payments, invoicing, and payroll app built on QoreChain Diana Testnet (Chain ID 9800) for freelancers, everyday users, and businesses:

1. Client-Side Quantum Encryption (ML-KEM-1024 + X25519):
Payment memos, itemized freelance invoices, rent receipts, and employee pay stubs are encrypted directly in the browser using @qorechain/qoreseal before touching the blockchain. Only the intended recipient(s) can decrypt them.

2. Verified Recipient Key Directory (PaySealKeyDirectory.sol):
Users register their ML-KEM-1024 + X25519 Recipient Card and optional human-readable handle (@alice.qor) on-chain. The contract verifies their ML-DSA-87 key status via pqcKeyStatus (0x...0a02) and binds the card using pqcVerify (0x...0a01).

3. 1-Transaction Confidential Batch Payroll:
Employers pay an entire team in QOR, fUSD, fETH, or fBTC in a single EVM transaction. Each employee receives their own individually encrypted pay stub so Alice cannot read Carol's salary, while the employer can audit the full run.

4. Optional Accountant / Tax Auditor View Keys:
Attach a scoped quarterly view key (for example, 2026-Q4) to any invoice or payroll batch so a tax accountant can decrypt and verify only that quarter's receipts without ever touching wallet funds.

5. Quantum-Locked Escrow (pqcVerify at 0x...0a01):
Optional escrow mode locks funds until the payer signs a 4,627-byte ML-DSA-87 post-quantum signature verified on-chain. Even if a hacker steals the payer's classical MetaMask key, escrowed funds cannot be released or refunded without the quantum key.

SECURITY & THREAT MODEL
- Starter Template Security Audit: Audited every file in create-qorechain-dapp@0.14.0 before installing dependencies (zero remote injection or malicious scripts).
- No Classical Key Drain: Escrow releases and key card updates require pqcVerify (0x...0a01), possessionProven from pqcKeyStatus (0x...0a02), and Scoped EVM Windows.
- XSS-Safe UI: All decrypted memos and invoice notes are rendered as strict plain-text nodes.
```

---

## 2b. How It's Made (Plain Text — Ready to Copy & Paste)

```text
PaySeal is a full-stack post-quantum fintech product built with three clean layers:

1. Smart Contracts (Hardhat 3 + hardhat-deploy v2 + Solidity 0.8.28 + TypeScript):
PaySealKeyDirectory.sol and PaySealConfidentialPay.sol handle ML-KEM-1024 Recipient Cards, 1-tx confidential batch payroll, live PRISM consensus epoch stamping (0x...0C01), and ML-DSA-87 quantum-protected escrow verified via pqcKeyStatus (0x...0a02) and pqcVerify (0x...0a01). Verified with 8 end-to-end Hardhat 3 + @qorechain/qoreseal tests.

2. Zero-Knowledge Notification & Workflow Backend (Node 24 + Fastify 5 + Drizzle ORM + PostgreSQL + BullMQ + Redis):
Never stores plaintext salaries or invoice memos -- only ML-KEM-1024 ciphertext envelopes and safe workflow metadata. Features automatic OpenAPI 3.1 annotations with Scalar UI (/docs), BullMQ background workers with Bull Board UI (/admin/queues) for automated overdue invoice reminders and recurring freelance retainer cycles, and Handlebars HTML email templates delivered via Resend SMTP.

3. Modern SaaS Frontend (React + Vite + React Router + Wagmi v2 + RainbowKit + QoreX + @qorechain/qoreseal):
Features a full marketing Home Page (use cases, How It Works, FAQ) and a unified multi-role Dashboard where every user can send one-time or recurring invoices, pay incoming bills, run 1-tx team payroll, track expected paychecks, or audit quarterly tax receipts with 1-click CSV export.
```

---

## 3. QoreChain Kits & On-Chain Features Declared

- **Kits (`package.json`):** `@qorechain/qoreseal`, `@qorechain/qoresign`, `@qorechain/pqc`, `@qorechain/sdk`, `@qorechain/evm`, `@qorechain/handles`, `@qorechain/qorex-rainbowkit`, `@qorechain/qorex-types`, `@qorechain/react`
- **Precompiles Used:** `pqcVerify` (`0x...0a01`), `pqcKeyStatus` (`0x...0a02`), `PRISM Consensus` (`0x...0C01`)
- **Testnet Actions:** `MsgRegisterPQCKeyV2`, `MsgRegisterKEMKey`, `MsgOpenEVMWindow` (unscoped deploy + scoped operational window), hybrid `ML-DSA-87` signature verification.

---

## 4. Deployed Testnet Addresses & Proof Transactions (`qorechain-diana`, Chain ID `9800`)

| Item | Address / Transaction Hash |
| :--- | :--- |
| **Deployer Native Address (`qor1...`)** | `qor1jv9qfmqgecpe4uup4crfwlgauavazh7fc2ra03` |
| **Deployer EVM Address (`0x...`)** | `0x930a04ec08CE039aF381Ae06977D1de759D15fc9` |
| **`PaySealKeyDirectory` Contract (`0x...`)** | `0xbca1d30c6aaccd57029aaeb028642551ce6dc7df` |
| **`PaySealConfidentialPay` Contract (`0x...`)** | `0x453ecae4dacfdd3dca221044b89c31a5441a270e` |
| **PQC Key Registration Tx (`MsgRegisterPQCKeyV2`)** | `F73AF788E597F48EEE0EDB2A2DCA141457BED1E160818D4EF3F1276E976156D9` |
| **`PaySealKeyDirectory` Deploy Tx** | `0x6072afbc6b546ea9d582cc46c450ee5d9dc674a0ed1dd6a358fff91904f28615` |
| **`PaySealConfidentialPay` Deploy Tx** | `0xe7bd2841869197340a6256722180ffd8e731298aaf571d34d49394afef4296cd` |
| **Unscoped Deploy Window Tx (`MsgOpenEVMWindow`)** | `08484ABA9023A85CA121103E315BD12F15BF49A6D87ABF3ED6B568BFA4E56CB7` |
| **Scoped Operational Window Tx (`MsgOpenEVMWindow`)** | `9F5B32B5EF1695131D9F2052F42A46726F36C9484C692370D9BC8AC99BCE391F` |

---

## 5. Demo Video Script (Strictly Under 2 min 55 sec — Total Runtime: ~2 min 45 sec)

> **Recording Tip:** Before hitting Record, have `http://localhost:5173` open, MetaMask unlocked on QoreChain Diana Testnet (`9800`) with an open 6-hour Scoped EVM Window (`pnpm run window open-scoped ...`), and `explore.qore.network` + `pnpm run test` ready in a second tab/terminal.

---

### Scene 1 — 0:00 to 0:25 (25s) | Home Page & The Problem
- **STEPS TO TAKE ON SCREEN:**
  1. Start on the PaySeal Home Page (`http://localhost:5173`).
  2. Slowly scroll past the Hero vault graphic, the 4 Use-Case cards (Freelancers, Rent/Bill Splits, Companies & Payroll, Accountants), and the Zero-Knowledge Security visual.
  3. Click **Open PaySeal Dashboard**.
- **WHAT TO SAY:**
  > "Hi! This is PaySeal, built on QoreChain for Build Before Q-Day. On normal blockchains, every time you pay rent, invoice a client, or run team payroll, your payment notes are exposed forever—and classical encryption can be harvested today and cracked once quantum computers arrive. PaySeal locks every invoice and pay stub in your browser with post-quantum ML-KEM-1024 encryption, adds automated email alerts and recurring billing, and never stores plaintext on our servers."

---

### Scene 2 — 0:25 to 0:55 (30s) | Real Wallet Sign-In & Creating a Post-Quantum Invoice
- **STEPS TO TAKE ON SCREEN:**
  1. Connect your testnet wallet (QoreX or MetaMask) and click **Sign In with Connected Wallet** (briefly note the 1-step Name & Email onboarding for first-time users).
  2. Click **Invoices & Bills** in the sidebar → click **Create New Invoice / Bill**.
  3. Fill in Title (*"Monthly Design Retainer"*), Category (*Freelance*), Amount (`0.1 QOR`), Billing Frequency (*One-Time* or *Recurring Monthly*), Payer Name & Email (notice your own payout wallet is pre-filled automatically!), a private memo, and click **Encrypt & Send Invoice**.
- **WHAT TO SAY:**
  > "Any user signs in directly with their QoreChain wallet—no passwords, no rigid role lock-in. Here I'm creating a confidential freelance invoice for 0.1 QOR. I can make it one-time or auto-recurring, attach an optional quarterly Accountant View Key, and write private line items. When I hit Send, my browser seals those details locally with @qorechain/qoreseal ML-KEM-1024 encryption, anchors the ciphertext hash, and automatically emails the payer a direct checkout link."

---

### Scene 3 — 0:55 to 1:45 (50s) | Public Checkout, Scan QR, Live EVM Window & On-Chain Payment
- **STEPS TO TAKE ON SCREEN:**
  1. Click **Scan QR / Checkout** on the invoice → click **Open Full Checkout Page** (`/pay/:id`).
  2. Click **Decrypt Locally** to reveal the private memo in the browser (point out the raw ciphertext underneath).
  3. Point to the **Scan QR with Mobile Wallet** code on the right.
  4. On the left, point out BOTH payment lanes: **QoreX Native (ML-DSA-87)** and **EVM Lane** (showing the live **EVM Window Open** badge + the 1-click **Open EVM Window** button).
  5. Click **Pay 0.1 QOR via EVM Lane** → confirm the real transaction in MetaMask calling `PaySealConfidentialPay` (`0x453e...270e`) → show the QR disappear and turn into **Payment Completed & Verified on QoreChain** with the clickable explorer link!
- **WHAT TO SAY:**
  > "When the payer opens the link from their email, they land on this checkout page. They can decrypt the private invoice details locally in their browser, scan the QR code from a mobile wallet, or pay right here. PaySeal supports both QoreX Native hybrid ML-DSA-87 payments and the EVM lane—complete with live EVM Authorisation Window status and a one-click Open EVM Window button. I'll pay via the EVM lane now through our deployed PaySealConfidentialPay contract... and once confirmed, the QR disappears, receipts are emailed to both sides, and the verified QoreChain transaction link appears."

---

### Scene 4 — 1:45 to 2:25 (40s) | Organizations, 1-Tx On-Chain Batch Payroll & Accountant Export
- **STEPS TO TAKE ON SCREEN:**
  1. Go back to the Dashboard → click **Organizations & Payroll** (`/app/organizations`).
  2. Show the paginated **Organization Cards** → click an organization card to open its workspace.
  3. Show the team roster (with direct Add Team Member, duplicate-email protection, and delete controls), then click **Run 1-Tx Batch Payroll Now**.
  4. Confirm the **single** batch transaction in MetaMask calling `executeConfidentialPayroll` on `PaySealConfidentialPay`!
  5. Briefly click **My Paychecks** (showing only paid receipts, zero coworker salary leakage) and **Accountant Portal** (showing **Export 2026-Q4 Tax CSV**).
- **WHAT TO SAY:**
  > "Any user can also create organizations and manage team payroll. Inside an organization, I can add employees, contractors, or an accountant directly—and pay the entire team in one single on-chain transaction using executeConfidentialPayroll. Every employee gets their own individually ML-KEM-1024 encrypted pay stub and an email receipt when paid—coworkers can never see each other's salaries—while an assigned accountant can decrypt only their authorized quarter and export a clean CSV tax report."
  >
  > *(While clicking **Run 1-Tx Batch Payroll Now** & confirming in MetaMask:)*  
  > "I'll click Run 1-Tx Batch Payroll Now... MetaMask pops up with a single batched transaction to PaySealConfidentialPay... and once confirmed, every team member is paid on-chain in one shot and receives their private receipt."

---

### Scene 5 — 2:25 to 2:45 (20s) | Live Contracts on Explorer & Hardhat 3 Tests
- **STEPS TO TAKE ON SCREEN:**
  1. Switch to `explore.qore.network` showing our live Diana Testnet (`9800`) contracts (`PaySealKeyDirectory` `0xbca1...c7df` & `PaySealConfidentialPay` `0x453e...270e`).
  2. Briefly flash the terminal showing `pnpm run test` (**8/8 passing** Hardhat 3 + QoreSeal tests).
- **WHAT TO SAY:**
  > "Both smart contracts are live on QoreChain Diana Testnet, locked behind a Scoped EVM Window, and backed by 8 passing Hardhat 3 post-quantum tests plus a zero-knowledge Fastify, Drizzle, PostgreSQL, and BullMQ notification engine. PaySeal makes everyday invoicing and payroll safe beyond Q-Day. Thanks for watching!"

---

## 6. Post-Hackathon & QOR Follow-On Grant Roadmap (Jan 2027+)

- **Milestone 1 (Month 1):** Mainnet (`qorechain-vladi`, Chain ID `9801`) launch with `@qorechain/handles` auto-resolution and PDF tax receipt exports for accountants.
- **Milestone 2 (Month 2):** Recurring subscription & payroll automation integrated with QoreChain `x/abstractaccount` spending limits.
- **Milestone 3 (Month 3):** CSV bulk payroll importer for DAOs and remote teams + QoreX mobile companion support.

---

## 7. Build-in-Public X (Twitter) Post Draft

> Just shipped **PaySeal** for `#BuildBeforeQDay` on `@QoreChain`!
>
> Send freelance invoices, rent payments, and 1-tx team payroll where every pay stub is locked with post-quantum **ML-KEM-1024** (`@qorechain/qoreseal`), supports optional Accountant View Keys, and protects escrow with on-chain **ML-DSA-87** (`pqcVerify`).
>
> Built with Hardhat 3 + Wagmi + QoreX.
> Repo: `<YOUR_GITHUB_URL>`
