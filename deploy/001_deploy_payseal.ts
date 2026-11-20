import { deployScript, artifacts } from "../rocketh/deploy.js";

/**
 * Hardhat-Deploy (v2 / Hardhat 3) TypeScript deployment script for PaySeal.
 *
 * Deploys:
 *   1. PaySealKeyDirectory   — On-chain QoreSeal ML-KEM-1024 + X25519 Recipient Card directory
 *   2. PaySealConfidentialPay — Confidential invoicing, personal payments & batch payroll contract
 *
 * Usage:
 *   Local simulated deploy:  pnpm run deploy:local
 *   QoreChain Diana testnet: pnpm run window open && pnpm run deploy:testnet
 */
export default deployScript(
  async ({ deploy, namedAccounts }) => {
    const { deployer } = namedAccounts;

    const keyDirectory = await deploy("PaySealKeyDirectory", {
      account: deployer,
      artifact: artifacts.PaySealKeyDirectory,
      args: [],
    });

    const confidentialPay = await deploy("PaySealConfidentialPay", {
      account: deployer,
      artifact: artifacts.PaySealConfidentialPay,
      args: [],
    });

    console.log("PaySealKeyDirectory deployed at:   ", keyDirectory.address);
    console.log("PaySealConfidentialPay deployed at:", confidentialPay.address);
  },
  { tags: ["PaySeal", "all"] },
);
