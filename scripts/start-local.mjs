import { cpSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
if (existsSync(".env")) process.loadEnvFile(".env");
const server = ".next/standalone";
if (!existsSync(server + "/server.js")) {
  throw new Error("Сначала выполните npm run build");
}
for (const dir of [".next/static", "public"]) {
  cpSync(dir, server + "/" + dir, { recursive: true });
}
process.env.DATABASE_PATH = resolve(process.env.DATABASE_PATH || "data/roomslot.db");
process.env.HOSTNAME = "127.0.0.1";
await import("../.next/standalone/server.js");
