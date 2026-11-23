# AI Usage Log (`AI_USAGE.md`) — PaySeal

This document records our transparent AI-assisted development workflow for the **Best AI-Native Build** special award at *Build Before Q-Day*.

---

## 1. AI Tools & Workflow

- **AI Coding Partner:** Google Antigravity (Gemini)
- **Human Architect & Product Direction:** Defined the multi-project strategy, expanded PaySeal beyond B2B to cover freelancers and everyday personal payments (rent, bill splitting, remittances) with optional quarterly accountant view keys, mandated starter template security auditing before package installation, and reviewed all smart contracts, tests, and UI flows.

## 2. How AI Accelerated Engineering & Security

1. **Starter Template Security Audit (Before Installing Packages):**
   - Scaffolded `create-qorechain-dapp` (`hardhat` and `viem-wagmi`) with `--no-install` and performed a line-by-line static review of every file for remote injection, obfuscated code, unauthorized endpoints, and hidden postinstall scripts ([docs/STARTER_SECURITY_AUDIT.md](docs/STARTER_SECURITY_AUDIT.md)).
2. **Smart Contract Engineering & Local Precompile Simulation:**
   - Designed and wrote `PaySealKeyDirectory.sol` and `PaySealConfidentialPay.sol` integrating QoreChain's `pqcVerify` (`0x...0a01`), `pqcKeyStatus` (`0x...0a02`), and `rlConsensusParams` (`0x...0c01`) precompiles.
   - Built deterministic local precompile mocks (`MockPQCVerify`, `MockPQCKeyStatus`, `MockPRISMConsensus`) injected via `hardhat_setCode` in Hardhat 3 so real `@qorechain/qoreseal` `ML-KEM-1024 + X25519` encryption/decryption and `ML-DSA-87` signature verification run end-to-end in local TypeScript tests.
3. **Frontend & Interactive Privacy Verification:**
   - Built the React + Wagmi v2 + RainbowKit + QoreX web interface with a live **3-Perspective Privacy Inspector** (Payee View vs. Accountant View vs. Public/Quantum Attacker View) using client-side `@qorechain/qoreseal` with strict plain-text rendering to prevent XSS.
