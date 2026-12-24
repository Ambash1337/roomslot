import { callOllama } from "../src/lib/ai/provider";

const examples = [
  ["завтра в 8 вечера", "20:00"],
  ["завтра в 8 утра", "08:00"],
  ["завтра в семь вечера", "19:00"],
  ["на завтра в 8:30 вечера", "20:30"],
  ["завтра в 6 вечера на 4 человека с проектором", "18:00"],
  ["за час до полудня", "11:00"],
  ["после завтрака", null],
  ["после ужина", null],
] as const;

async function main() {
  console.log(process.env.OLLAMA_MODEL || "qwen2.5:1.5b");
  for (const [phrase, expected] of examples) {
    const start = Date.now();
    try {
      const result = await callOllama(phrase, "2026-12-24");
      const time = result.start_time ?? result.time_of_day;
      console.log(phrase, time, expected === null ? "оценить вручную" : time === expected ? "OK" : "ожидалось " + expected, Date.now() - start, "ms");
      if (expected !== null && time !== expected) process.exitCode = 1;
    } catch (error) {
      console.error(phrase, error);
      process.exitCode = 1;
    }
  }
}

void main();
