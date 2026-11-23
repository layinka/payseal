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
We started by auditing the official create-qorechain-dapp@0.14.0 (hardhat and viem-wagmi) starter templates line-by-line to guarantee a clean, injection-free base. From there, we built two Solidity 0.8.28 smart contracts (PaySealKeyDirectory.sol and PaySealConfidentialPay.sol) using Hardhat 3, hardhat-deploy v2 (rocketh), OpenZeppelin Contracts v5, and TypeScript.

On the cryptography side, the React + Wagmi v2 + RainbowKit + QoreX frontend encrypts every invoice, receipt, and employee pay stub directly in the browser using @qorechain/qoreseal (ML-KEM-1024 + X25519 hybrid envelopes) so plaintext never touches the blockchain.

For escrow releases and key directory updates, our contracts call QoreChain's built-in pqcKeyStatus (0x...0a02) and pqcVerify (0x...0a01) precompiles -- fetching the 2,592-byte ML-DSA-87 public key dynamically (saving over 1.6M gas vs. SSTORE and supporting automatic key rotation) and stamping live PRISM consensus epochs from 0x...0C01. We also built a custom window.ts CLI to automate ML-DSA-87 / ML-KEM-1024 key registration and Scoped EVM Windows, and verified the entire flow with 8 end-to-end Hardhat 3 + QoreSeal tests.
```

---

## 3. QoreChain Kits & On-Chain Features Declared

- **Kits (`package.json`):** `@qorechain/qoreseal`, `@qorechain/qoresign`, `@qorechain/pqc`, `@qorechain/sdk`, `@qorechain/evm`, `@qorechain/handles`, `@qorechain/qorex-rainbowkit`, `@qorechain/qorex-types`, `@qorechain/react`
- **Precompiles Used:** `pqcVerify` (`0x...0a01`), `pqcKeyStatus` (`0x...0a02`), `PRISM Consensus` (`0x...0C01`)
- **Testnet Actions:** `MsgRegisterPQCKeyV2`, `MsgRegisterKEMKey`, `MsgOpenEVMWindow` (unscoped deploy + scoped operational window), hybrid `ML-DSA-87` signature verification.

---

## 4. Deployed Testnet Addresses & Proof Transactions (`qorechain-diana`, Chain ID `9800`)

*(Fill these in right after running `pnpm run deploy:testnet` and `pnpm run window open-scoped`)*

| Item | Address / Transaction Hash |
| :--- | :--- |
| **Deployer Native Address (`qor1...`)** | `[FILL_AFTER_TESTNET_DEPLOY]` |
| **Deployer EVM Address (`0x...`)** | `[FILL_AFTER_TESTNET_DEPLOY]` |
| **`PaySealKeyDirectory` Contract (`0x...`)** | `[FILL_AFTER_TESTNET_DEPLOY]` |
| **`PaySealConfidentialPay` Contract (`0x...`)** | `[FILL_AFTER_TESTNET_DEPLOY]` |
| **PQC Key Registration Tx (`MsgRegisterPQCKeyV2`)** | `[FILL_AFTER_TESTNET_DEPLOY]` |
| **QoreSeal KEM Key Registration Tx (`MsgRegisterKEMKey`)** | `[FILL_AFTER_TESTNET_DEPLOY]` |
| **Scoped EVM Window Tx (`MsgOpenEVMWindow`)** | `[FILL_AFTER_TESTNET_DEPLOY]` |
| **Sample Confidential Payment / Payroll Tx** | `[FILL_AFTER_TESTNET_DEPLOY]` |

---

## 5. 3-Minute Demo Video Script (Target: 2 min 45 sec)

- **0:00 – 0:25 | The Hook (Plain English):**
  "Hi! I'm showing **PaySeal**, built on QoreChain for `#BuildBeforeQDay`. When you pay rent, invoice a client, or run team payroll on a public blockchain, everyone can see your notes—and classical encryption can be harvested today and cracked by quantum computers. PaySeal locks every invoice and pay stub inside a post-quantum `ML-KEM-1024` envelope."
- **0:25 – 0:55 | Connecting QoreX & Registering Quantum Keys:**
  Show connecting QoreX on Diana Testnet (`9800`). Point to the live `ML-DSA-87` status badge and `ML-KEM-1024` Recipient Card registered in `PaySealKeyDirectory.sol`.
- **0:55 – 1:45 | Live Confidential Invoice + Accountant View Key:**
  Fill in a freelance invoice or rent payment in the UI, attach an optional quarterly Accountant View Key (`2026-Q4`), and click **Encrypt & Send**. Show the raw encrypted ciphertext on-chain (unreadable gibberish to the public!), then switch to the recipient/accountant view and click **Decrypt Locally** to reveal the clean invoice in the browser.
- **1:45 – 2:20 | 1-Tx Batch Payroll & Quantum Escrow Proof:**
  Show the Hardhat 3 test suite (`pnpm run test` — **8/8 passing**) demonstrating 1-transaction batch payroll (where Alice cannot decrypt Carol's salary) and `pqcVerify` (`0x...0a01`) blocking a classical key from releasing escrowed funds.
- **2:20 – 2:45 | Wrap-Up & Post-Hackathon Vision:**
  Show the verified contract addresses on `explore.qore.network` and explain the QOR grant roadmap (PDF invoice exports, recurring payroll schedules, and mainnet launch).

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
