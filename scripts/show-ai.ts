import {buildSystemPrompt, schemaFor} from "../src/lib/ai/provider";
async function demo(){
 const body={model:process.env.OLLAMA_MODEL || "qwen2.5:7b",stream:false,format:schemaFor("завтра после обеда на 4 человека с проектором"),keep_alive:"30m",options:{temperature:0,num_predict:256,num_gpu:0},messages:[{role:"system",content:buildSystemPrompt(process.argv.includes("--today") ? new Intl.DateTimeFormat("en-CA", {timeZone:"Europe/Moscow",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()) : "2026-04-15")},{role:"user",content:"завтра после обеда на 4 человека с проектором"}]};
 const res=await fetch((process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/$/, "") + "/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(120000)});
 const response=await res.json();
 if (!res.ok || !response.done || !response.message?.content) throw new Error(response.error || "Ollama не вернула ответ");
 if (!process.argv.includes("--quiet")) console.log(JSON.stringify({body,response},null,2));
}
demo();
