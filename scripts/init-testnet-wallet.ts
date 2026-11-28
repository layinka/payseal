import crypto from "node:crypto";
import fs from "node:fs";
import { generatePqcRecoveryCode } from "@qorechain/sdk";
import { privateKeyToAccount } from "viem/accounts";
import { toQorAddress } from "@qorechain/evm";

const privKey = (`0x${crypto.randomBytes(32).toString("hex")}`) as `0x${string}`;
const recoveryCode = generatePqcRecoveryCode();
const evmAddress = privateKeyToAccount(privKey).address;
const qorAddress = toQorAddress(evmAddress);

const envContent = [
  "# Throwaway Diana Testnet (Chain ID 9800) Deployer Account — NEVER COMMIT OR USE ON MAINNET!",
  "QORE_NETWORK=testnet",
  `PRIVATE_KEY=${privKey}`,
  `QORE_PQC_RECOVERY_CODE=${recoveryCode}`,
  "",
].join("\n");

fs.writeFileSync(".env", envContent, "utf8");
console.log("Generated fresh throwaway Diana Testnet deployer credentials into payseal/.env");
console.log("Public EVM Address (0x...):   ", evmAddress);
console.log("Public Native Address (qor1...):", qorAddress);
