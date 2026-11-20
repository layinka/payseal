import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setupDeployScripts } from "rocketh";
import { deploy } from "@rocketh/deploy";
import { config } from "./config.js";

function loadArtifact(contractPath: string, contractName: string) {
  const fullPath = resolve(
    process.cwd(),
    "artifacts",
    "contracts",
    contractPath,
    `${contractName}.json`,
  );
  return JSON.parse(readFileSync(fullPath, "utf8"));
}

const extensions = { deploy };

const { deployScript } = setupDeployScripts<typeof extensions, typeof config.accounts, typeof config.data>(
  extensions,
);

const artifacts = {
  get PaySealKeyDirectory() {
    return loadArtifact("PaySealKeyDirectory.sol", "PaySealKeyDirectory");
  },
  get PaySealConfidentialPay() {
    return loadArtifact("PaySealConfidentialPay.sol", "PaySealConfidentialPay");
  },
};

export { deployScript, artifacts };
