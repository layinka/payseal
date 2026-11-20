import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Reads `hardhat-deploy` output from `deployments/qorechainTestnet/` and updates
 * `frontend/src/contracts/paysealConfig.ts` with the live deployed contract addresses.
 */
const networkDir = resolve(process.cwd(), "deployments", "qorechainTestnet");
const keyDirFile = resolve(networkDir, "PaySealKeyDirectory.json");
const payFile = resolve(networkDir, "PaySealConfidentialPay.json");

if (!existsSync(keyDirFile) || !existsSync(payFile)) {
  console.error(
    "Deployment artifacts not found in deployments/qorechainTestnet/. Run `pnpm run deploy:testnet` first.",
  );
  process.exit(1);
}

const keyDir = JSON.parse(readFileSync(keyDirFile, "utf8")) as { address: string };
const pay = JSON.parse(readFileSync(payFile, "utf8")) as { address: string };

const configPath = resolve(process.cwd(), "frontend", "src", "contracts", "paysealConfig.ts");
let content = readFileSync(configPath, "utf8");
content = content
  .replace(
    /PaySealKeyDirectory:\s*"0x[0-9a-fA-F]{40}"\s*as\s*Address/,
    `PaySealKeyDirectory: "${keyDir.address}" as Address`,
  )
  .replace(
    /PaySealConfidentialPay:\s*"0x[0-9a-fA-F]{40}"\s*as\s*Address/,
    `PaySealConfidentialPay: "${pay.address}" as Address`,
  );

writeFileSync(configPath, content, "utf8");
console.log("Updated frontend/src/contracts/paysealConfig.ts:");
console.log("  PaySealKeyDirectory:   ", keyDir.address);
console.log("  PaySealConfidentialPay:", pay.address);
