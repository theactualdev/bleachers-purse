import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

// The contract ID and network live in one file at the top of the repo, shared with the demo.
const shared = fileURLToPath(new URL("../.env", import.meta.url));
if (existsSync(shared)) process.loadEnvFile(shared);

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Keeps `next dev` from writing its own AGENTS.md here. The one at the top of the repo covers this.
  agentRules: false,
  experimental: { agentUpgrade: false },
  turbopack: { root: fileURLToPath(new URL(".", import.meta.url)) },
};

export default config;
