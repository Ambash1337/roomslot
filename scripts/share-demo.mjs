import {spawn, spawnSync} from "node:child_process";
import {existsSync, mkdirSync, mkdtempSync, copyFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {createServer} from "node:net";
import {createInterface} from "node:readline/promises";
import {setTimeout as sleep} from "node:timers/promises";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const local = process.argv.includes("--local");
const windows = process.platform === "win32";
const nginx = process.env.NGINX_EXE || (windows ? "C:\\nginx\\nginx.exe" : "nginx");
const dir = mkdtempSync(join(tmpdir(), "roomslot-"));
mkdirSync(join(dir, "logs"));
copyFileSync("deploy/demo-nginx.conf", join(dir, "demo.conf"));
const db = join(dir, "demo.db");
const ollama = "http://127.0.0.1:11434";
const url = "http://127.0.0.1:17860";
Object.assign(process.env, {
  PORT:"17861", DATABASE_PATH:db, AI_PROVIDER:"ollama",
  OLLAMA_MODEL:"qwen2.5:7b", OLLAMA_URL:ollama, OLLAMA_HOST:"127.0.0.1:11434",
  CLOUD_AI_API_KEY:"", CLOUD_AI_URL:"", CLOUD_AI_MODEL:""
});
const children = new Set();
function stop(code) {
  for (const child of children) {
    if (windows && child.pid) spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {stdio:"ignore"});
    else child.kill();
  }
  process.exit(code);
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
function run(cmd, args, background=false, cwd=process.cwd()) {
  const child=spawn(cmd,args,{stdio:"inherit",cwd});
  children.add(child);
  child.once("error", err => {console.error(err.message);stop(1);});
  return new Promise(resolve => child.once("exit", code => {
    children.delete(child);
    if(background || code!==0) {console.error(cmd,"завершился",code);stop(1);}
    resolve();
  }));
}
async function ready(endpoint) {
  for(let i=0;i<60;i++){
    try {
      const r=await fetch(endpoint,{signal:AbortSignal.timeout(2000)});
      if(r.ok) {await r.json();return;}
    } catch { /* ждём запуска */ }
    await sleep(1000);
  }
  throw Error("Нет ответа от "+endpoint);
}
async function main(){
  for (const port of [17860,17861]) await new Promise((resolve,reject)=>{
    const server=createServer();
    server.once("error",()=>reject(Error("Порт занят: "+port)));
    server.listen(port,"127.0.0.1",()=>server.close(resolve));
  });
  for(const [cmd,arg] of [[nginx,"-v"],["ollama","--version"],...local?[]:[["cloudflared","--version"]]]){
    if(spawnSync(cmd,[arg],{cwd:dir,stdio:"ignore"}).error) throw Error("Не найден "+cmd+". См. docs/windows-server.md");
  }
  console.log("Откройте приложение Ollama. Ожидаю локальный API.");
  await ready(ollama+"/api/tags");
  if(spawnSync("ollama",["show",process.env.OLLAMA_MODEL],{stdio:"ignore"}).status!==0)
    await run("ollama",["pull",process.env.OLLAMA_MODEL]);
  process.env.DATABASE_PATH=":memory:";
  await run(process.execPath,["node_modules/next/dist/bin/next","build","--webpack"]);
  process.env.DATABASE_PATH=db;
  if(existsSync(db)) throw Error("Нужна пустая демобаза");
  await run(process.execPath,["--import","tsx","scripts/seed.ts"]);
  console.log("Прогрев Qwen 2.5 7B");
  await run(process.execPath,["--import","tsx","scripts/show-ai.ts","--today","--quiet"]);
  run(process.execPath,["scripts/start-local.mjs"],true);
  await ready("http://127.0.0.1:17861/api/rooms");
  run(nginx,["-p",dir.replaceAll("\\","/")+"/","-c","demo.conf","-g","daemon off;"],true,dir);
  await ready(url+"/api/rooms");
  console.log("Локальный адрес",url,"Для остановки нажмите Ctrl+C.");
  if(local) return;
  console.log("Любой посетитель сможет смотреть и отменять брони. Только вымышленные данные.");
  const rl=createInterface({input:process.stdin,output:process.stdout});
  const answer=await rl.question("Открыть публичную ссылку? Введите YES: ");
  rl.close();
  if(answer.trim()!=="YES") stop(0);
  await run("cloudflared",["tunnel","--no-autoupdate","--url",url]);
  stop(0);
}
main().catch(err=>{console.error(err.message);stop(1);});
