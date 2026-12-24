import {buildSystemPrompt, schemaFor} from "../src/lib/ai/provider";
async function demo(){
 const body={model:process.env.OLLAMA_MODEL || "qwen2.5:1.5b",stream:false,format:schemaFor("завтра после обеда на 4 человека с проектором"),keep_alive:"30m",options:{temperature:0,num_predict:256},messages:[{role:"system",content:buildSystemPrompt("2026-04-15")},{role:"user",content:"завтра после обеда на 4 человека с проектором"}]};
 const res=await fetch("http://127.0.0.1:11434/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
 console.log(JSON.stringify({body,response:await res.json()},null,2));
}
demo();
