import type { UserConfig } from "@rocketh/core/types";

export const config = {
  accounts: {
    deployer: {
      default: 0,
    },
  },
  data: {},
} as const satisfies UserConfig;

export type PaySealConfig = typeof config;
