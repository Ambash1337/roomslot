import { copyFileSync, constants, existsSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

if (!existsSync(".env")) copyFileSync(".env.example", ".env", constants.COPYFILE_EXCL);
process.loadEnvFile(".env");
const db = resolve(process.env.DATABASE_PATH || "data/roomslot.db");
if (db !== resolve("data/roomslot.db")) {
  throw new Error("Нестандартный DATABASE_PATH. Проверьте конфигурацию базы вручную.");
}
if (existsSync(db)) {
  console.log("База уже существует. Данные сохранены.");
} else {
  const result = spawnSync(process.execPath, ["--import", "tsx", "scripts/seed.ts"], { stdio: "inherit" });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
