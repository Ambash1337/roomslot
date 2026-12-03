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