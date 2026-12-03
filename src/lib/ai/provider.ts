import { z } from "zod";
import type { EquipmentTag } from "@/types/domain";

export const EQUIPMENT_TAGS = [
    "projector",
    "whiteboard",
    "vcs",
    "computers",
    "microphone",
] as const;

export const RawAiSchema = z.object({
    exact_date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable()
        .default(null),
    date_offset_days: z.number().int().min(0).max(30).nullable().default(null),
    target_weekday: z.number().int().min(1).max(7).nullable().default(null),
    start_time: z
        .string()
        .regex(/^\d{2}:\d{2}$/)
        .nullable()
        .default(null),
    end_time: z
        .string()
        .regex(/^\d{2}:\d{2}$/)
        .nullable()
        .default(null),
    duration_minutes: z.number().int().min(30).max(360).nullable().default(null),
    time_of_day: z.enum(["morning", "afternoon", "evening"]).nullable().default(null),
    attendees_count: z.number().int().min(1).max(200).nullable().default(null),
    equipment: z.array(z.enum(EQUIPMENT_TAGS)).default([]),
});

export type RawParsedIntent = z.infer<typeof RawAiSchema>;

export interface AiParserProvider {
    name: "ollama" | "cloud" | "mock";
    parse(query: string, referenceDate: string): Promise<RawParsedIntent>;
}

export class AiTimeoutError extends Error {
    constructor(message = "ИИ-модуль не успел ответить за 12 секунд") {
        super(message);
        this.name = "AiTimeoutError";
    }
}

export class AiProviderError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "AiProviderError";
    }
}

export const AI_TIMEOUT_MS = 12_000;

const OLLAMA_JSON_SCHEMA = {
    type: "object",
    properties: {
        exact_date: { type: ["string", "null"] },
        date_offset_days: { type: ["integer", "null"] },
        target_weekday: { type: ["integer", "null"] },
        start_time: { type: ["string", "null"] },
        end_time: { type: ["string", "null"] },
        duration_minutes: { type: ["integer", "null"] },
        time_of_day: {
            type: ["string", "null"],
            enum: ["morning", "afternoon", "evening", null],
        },
        attendees_count: { type: ["integer", "null"] },
        equipment: {
            type: "array",
            items: { type: "string", enum: [...EQUIPMENT_TAGS] },
        },
    },
    required: [
        "exact_date",
        "date_offset_days",
        "target_weekday",
        "start_time",
        "end_time",
        "duration_minutes",
        "time_of_day",
        "attendees_count",
        "equipment",
    ],
};

function buildSystemPrompt(referenceDate: string): string {
    return `Ты парсер запросов на бронирование аудиторий. Верни ТОЛЬКО валидный JSON по схеме.
Базовая дата (Europe/Moscow): ${referenceDate}.

Правила извлечения даты (заполняй только одно наиболее подходящее поле, остальные null):
- Явная дата (например "20 апреля"): exact_date в формате YYYY-MM-DD.
- Относительный сдвиг ("сегодня" -> 0, "завтра" -> 1, "послезавтра" / "через два дня" -> 2): date_offset_days.
- День недели ("в понедельник" -> 1, ..., "в пятницу" -> 5, "в субботу" -> 6, "в воскресенье" -> 7): target_weekday.
Не вычисляй календарные сдвиги вручную для относительных слов — используй date_offset_days или target_weekday.

Правила времени:
- start_time и end_time строго в формате HH:MM (24 часа). Например "полтретьего" -> "14:30", "в 6 вечера" -> "18:00".
- Если указана длительность ("на час" -> 60, "на полтора часа" -> 90, "на два часа" -> 120), заполни duration_minutes.
- Если указано только время суток: "утром" -> "morning", "после обеда" -> "afternoon", "вечером" -> "evening".

Словарь оборудования (только эти теги в массиве equipment):
- проектор, экран -> "projector"
- доска, маркерная доска -> "whiteboard"
- ВКС, зум, zoom, видеозвонок, созвон, видеоконференцсвязь -> "vcs"
- компьютеры, компьютерный класс, ПК -> "computers"
- микрофон -> "microphone"

attendees_count — целое число участников (например "на троих" -> 3), либо null если не указано.`;
}

function normalizeRawIntent(input: unknown): RawParsedIntent {
    const parsed = RawAiSchema.parse(input);
    const uniqueEquipment = Array.from(new Set(parsed.equipment)) as EquipmentTag[];
    return { ...parsed, equipment: uniqueEquipment };
}

export async function callOllama(
    query: string,
    referenceDate = new Date().toISOString().slice(0, 10)
): Promise<RawParsedIntent> {
    const baseUrl = (process.env.OLLAMA_URL || "http://localhost:11434").replace(/\/$/, "");
    const model = process.env.OLLAMA_MODEL || "qwen2.5:1.5b";

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

    try {
        const res = await fetch(`${baseUrl}/api/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
                model,
                stream: false,
                format: OLLAMA_JSON_SCHEMA,
                options: { temperature: 0 },
                messages: [
                    { role: "system", content: buildSystemPrompt(referenceDate) },
                    { role: "user", content: query },
                ],
            }),
        });

        if (!res.ok) {
            throw new AiProviderError(`Ollama вернула HTTP ${res.status}`);
        }

        const data = (await res.json()) as { message?: { content?: string } };
        const content = data?.message?.content;
        if (!content) {
            throw new AiProviderError("Пустой ответ от Ollama");
        }

        return normalizeRawIntent(JSON.parse(content));
    } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") {
            throw new AiTimeoutError();
        }
        if (err instanceof AiProviderError || err instanceof AiTimeoutError) {
            throw err;
        }
        throw new AiProviderError(
            err instanceof Error ? `Ошибка Ollama: ${err.message}` : "Неизвестная ошибка Ollama"
        );
    } finally {
        clearTimeout(timer);
    }
}

export const ollamaProvider: AiParserProvider = {
    name: "ollama",
    parse: callOllama,
};

const MONTHS_RU: Record<string, string> = {
    январ: "01",
    феврал: "02",
    март: "03",
    апрел: "04",
    ма: "05",
    июн: "06",
    июл: "07",
    август: "08",
    сентябр: "09",
    октябр: "10",
    ноябр: "11",
    декабр: "12",
};

const WEEKDAYS_RU: Array<[RegExp, number]> = [
    [/понедельник/i, 1],
    [/вторник/i, 2],
    [/сред[ауеы]/i, 3],
    [/четверг/i, 4],
    [/пятниц[ауеы]/i, 5],
    [/суббот[ауеы]/i, 6],
    [/воскресень[еяю]/i, 7],
];

function pad2(n: number): string {
    return String(n).padStart(2, "0");
}

function formatHm(hour: number, min = 0): string | null {
    if (hour < 0 || hour > 23 || min < 0 || min > 59) return null;
    return `${pad2(hour)}:${pad2(min)}`;
}

export async function callMock(
    query: string,
    referenceDate = new Date().toISOString().slice(0, 10)
): Promise<RawParsedIntent> {
    const q = query.toLowerCase();

    let exact_date: string | null = null;
    let date_offset_days: number | null = null;
    let target_weekday: number | null = null;

    const explicitDateMatch = q.match(/(\d{1,2})\s+([а-яё]+)/i);
    if (explicitDateMatch) {
        const day = Number(explicitDateMatch[1]);
        const monthStem = Object.keys(MONTHS_RU).find((stem) =>
            explicitDateMatch[2].startsWith(stem)
        );
        if (monthStem && day >= 1 && day <= 31) {
            const year = referenceDate.slice(0, 4);
            exact_date = `${year}-${MONTHS_RU[monthStem]}-${pad2(day)}`;
        }
    }

    if (!exact_date) {
        if (/послезавтра|через\s+(2|два)\s+дн/i.test(q)) {
            date_offset_days = 2;
        } else if (/завтра/i.test(q)) {
            date_offset_days = 1;
        } else if (/сегодня/i.test(q)) {
            date_offset_days = 0;
        } else {
            for (const [re, wd] of WEEKDAYS_RU) {
                if (re.test(q)) {
                    target_weekday = wd;
                    break;
                }
            }
        }
    }

    let start_time: string | null = null;
    let end_time: string | null = null;
    let duration_minutes: number | null = null;
    let time_of_day: "morning" | "afternoon" | "evening" | null = null;

    if (/утр[оае]м?/.test(q)) time_of_day = "morning";
    else if (/после\s+обеда/.test(q)) time_of_day = "afternoon";
    else if (/вечер[оае]м?/.test(q)) time_of_day = "evening";

    const rangeMatch = q.match(
        /с\s+(\d{1,2})(?::(\d{2}))?\s+до\s+(\d{1,2})(?::(\d{2}))?/
    );
    if (rangeMatch) {
        start_time = formatHm(Number(rangeMatch[1]), Number(rangeMatch[2] || 0));
        end_time = formatHm(Number(rangeMatch[3]), Number(rangeMatch[4] || 0));
    } else if (/полтретьего/.test(q)) {
        start_time = "14:30";
        if (/до\s+(4|четыр)/.test(q)) end_time = "16:00";
    } else {
        const singleMatch = q.match(/(?:часов\s+в|в|с)\s+(\d{1,2})(?::(\d{2}))?/);
        if (singleMatch) {
            start_time = formatHm(Number(singleMatch[1]), Number(singleMatch[2] || 0));
        }
    }

    if (/полтора\s+часа/.test(q)) duration_minutes = 90;
    else if (/на\s+(2|два)\s+часа/.test(q)) duration_minutes = 120;
    else if (/на\s+(?:1\s+)?час\b/.test(q)) duration_minutes = 60;

    let attendees_count: number | null = null;
    if (/на\s+троих/.test(q)) attendees_count = 3;
    else if (/на\s+двоих/.test(q)) attendees_count = 2;
    else {
        const countMatch =
            q.match(/на\s+(\d{1,3})\s*(?:человек|чел|мест)/) ||
            q.match(/(\d{1,3})\s*(?:человек|чел|мест)/);
        if (countMatch) {
            attendees_count = Number(countMatch[1]);
        }
    }

    const equipment: EquipmentTag[] = [];
    if (/проектор|экран/.test(q)) equipment.push("projector");
    if (/доск/.test(q)) equipment.push("whiteboard");
    if (/вкс|зум|zoom|видеозвон|созвон/.test(q)) equipment.push("vcs");
    if (/компьютер|пк\b/.test(q)) equipment.push("computers");
    if (/микрофон/.test(q)) equipment.push("microphone");

    return normalizeRawIntent({
        exact_date,
        date_offset_days,
        target_weekday,
        start_time,
        end_time,
        duration_minutes,
        time_of_day,
        attendees_count,
        equipment,
    });
}

export async function callCloud(
    query: string,
    referenceDate = new Date().toISOString().slice(0, 10)
): Promise<RawParsedIntent> {
    const baseUrl = (process.env.CLOUD_AI_URL || "").replace(/\/$/, "");
    const apiKey = process.env.CLOUD_AI_API_KEY || "";
    const model = process.env.CLOUD_AI_MODEL || "gpt-4o-mini";

    if (!baseUrl || !apiKey) {
        throw new AiProviderError("Не заданы CLOUD_AI_URL или CLOUD_AI_API_KEY в .env");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

    try {
        const res = await fetch(`${baseUrl}/chat/completions`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${apiKey}`,
            },
            signal: controller.signal,
            body: JSON.stringify({
                model,
                temperature: 0,
                response_format: { type: "json_object" },
                messages: [
                    { role: "system", content: buildSystemPrompt(referenceDate) },
                    { role: "user", content: query },
                ],
            }),
        });

        if (!res.ok) {
            throw new AiProviderError(`Cloud AI вернул HTTP ${res.status}`);
        }

        const data = (await res.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data?.choices?.[0]?.message?.content;
        if (!content) {
            throw new AiProviderError("Пустой ответ от Cloud AI");
        }

        const cleaned = content.replace(/^```json\s*|\s*```$/g, "").trim();
        return normalizeRawIntent(JSON.parse(cleaned));
    } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") {
            throw new AiTimeoutError();
        }
        if (err instanceof AiProviderError || err instanceof AiTimeoutError) {
            throw err;
        }
        throw new AiProviderError(
            err instanceof Error ? `Ошибка Cloud AI: ${err.message}` : "Неизвестная ошибка Cloud AI"
        );
    } finally {
        clearTimeout(timer);
    }
}

export type ActiveAiProvider = "ollama" | "cloud" | "mock";

export const mockProvider: AiParserProvider = { name: "mock", parse: callMock };
export const cloudProvider: AiParserProvider = { name: "cloud", parse: callCloud };

export async function parseWithProvider(
    query: string,
    referenceDate: string
): Promise<{ provider: ActiveAiProvider; raw: RawParsedIntent }> {
    const mode = (process.env.AI_PROVIDER || "mock").toLowerCase();

    if (mode === "ollama") {
        return { provider: "ollama", raw: await ollamaProvider.parse(query, referenceDate) };
    }
    if (mode === "cloud") {
        return { provider: "cloud", raw: await cloudProvider.parse(query, referenceDate) };
    }
    return { provider: "mock", raw: await mockProvider.parse(query, referenceDate) };
}