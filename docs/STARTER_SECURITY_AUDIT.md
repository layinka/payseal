# Starter Template Security Audit Report (`create-qorechain-dapp@0.14.0`)

Before installing a single npm package or running any starter code, we scaffolded both official QoreChain templates (`hardhat` and `viem-wagmi`) with `--no-install` and inspected **every single generated file line by line**.

---

## 1. Plain-English Verdict: **SAFE TO USE (No Remote Injection or Malware Found)**

Both official starter templates are clean, minimal, transparent, and safe to build on. Specifically, we verified:

| Security Check | Hardhat 3 Template (`payseal/`) | Wagmi Frontend Template (`payseal/frontend/`) | Result |
| :--- | :--- | :--- | :--- |
| **Remote Code Injection (`eval`, `new Function`, remote `<script>`, `child_process`)** | None found in any `.ts` or `.sol` file. | None found; `index.html` loads only local `/src/main.tsx`. | **PASS** |
| **Hidden Install Scripts (`preinstall`, `postinstall`, `prepare`)** | None in `package.json`. | None in `package.json`. | **PASS** |
| **Private Key / Seed Exfiltration** | `scripts/window.ts` reads `PRIVATE_KEY` / `QORE_MNEMONIC` strictly locally to sign transactions and sends signed data only to official QoreChain endpoints. | No private keys are stored or sent anywhere; connects only through browser wallets (QoreX / MetaMask). | **PASS** |
| **Unauthorized Network Endpoints** | Talks only to `evm-testnet.qore.host`, `api-testnet.qore.host`, `rpc-testnet.qore.host` (and mainnet equivalents). | Vite proxy forwards `/lcd-testnet` and `/lcd-mainnet` strictly to `api-testnet.qore.host` and `api.qore.host`. | **PASS** |
| **Hardcoded Real Secrets** | `.env` contains only a zero placeholder (`0x0000...0000`). | `.env` has an empty `VITE_WALLETCONNECT_PROJECT_ID`. | **PASS** |

---

## 2. Extra Security Hardening We Are Adding for PaySeal

Even though the starter templates are clean, we are applying three extra safeguards as we build **PaySeal**:

1. **Strict `.gitignore` Protection:** Ensuring `.env`, `.env.local`, and any throwaway testnet key files are explicitly ignored by Git so secrets can never be committed to GitHub.
2. **XSS Protection When Decrypting Untrusted Invoices:** Because PaySeal decrypts invoice descriptions and payment memos written by *other* users inside your browser, we will render all decrypted fields as **strict plain text in React** (never using `dangerouslySetInnerHTML` or executing markdown/HTML tags from decrypted envelopes). That makes remote script injection through a malicious encrypted invoice impossible.
3. **Smart Contract Hardening (Checks-Effects-Interactions + ReentrancyGuard + `possessionProven`):** Every Solidity contract in PaySeal will enforce `nonReentrant`, validate `registered && algorithmId == 1 && possessionProven` from `pqcKeyStatus` (`0x...0a02`), and bind `block.chainid` + `address(this)` + `nonce` in every `pqcVerify` (`0x...0a01`) signature check.
