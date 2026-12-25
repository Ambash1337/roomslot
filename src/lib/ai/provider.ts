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

export const OLLAMA_JSON_SCHEMA = {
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

export function buildSystemPrompt(referenceDate: string): string {
    return `Ты парсер запросов на бронирование аудиторий. Верни ТОЛЬКО валидный JSON по схеме.
Все отсутствующие значения — null, оборудование — [] при отсутствии. Не добавляй оборудование, которого нет в запросе.
Базовая дата (Europe/Moscow): ${referenceDate}.

Правила извлечения даты (заполняй только одно наиболее подходящее поле, остальные null):
- Явная дата (например "20 апреля"): exact_date в формате YYYY-MM-DD.
- Относительный сдвиг ("сегодня" -> 0, "завтра" -> 1, "послезавтра" / "через два дня" -> 2): date_offset_days.
- День недели ("в понедельник" -> 1, ..., "в пятницу" -> 5, "в субботу" -> 6, "в воскресенье" -> 7): target_weekday.
Не вычисляй календарные сдвиги вручную для относительных слов — используй date_offset_days или target_weekday.

Правила времени:
- Понимай смысл фразы. Считай, что завтрак заканчивается в 10:00, обед в 14:00, ужин в 19:30. Для косвенного времени предложи разумное начало по Москве в пределах 08:00–21:00. Примеры: "после завтрака" → start_time "10:00", "после ужина" → "19:30", "за час до полудня" → "11:00", "к концу рабочего дня" → "17:00".
- Без указания конца end_time=null. Без явной длительности duration_minutes=null. Если времени нет, все временные поля null.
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

const mentions: Record<EquipmentTag, RegExp> = {
    projector: /проектор|экран|projector/u,
    whiteboard: /доск|досок|whiteboard/u,
    computers: /компьютер|computers|(?<!\p{L})пк(?!\p{L})/u,
    microphone: /микрофон|microphone/u,
    vcs: /вкс|зум|zoom|видеозвон|видеоконференц|созвон|vcs/u,
};

function mentionedTags(query: string) {
    const text = query.toLowerCase().replaceAll("ё", "е");
    return EQUIPMENT_TAGS.filter(tag => mentions[tag].test(text));
}

// Ограничиваем форму ответа признаками фразы, значения извлекает модель.
export function schemaFor(query: string) {
    const q = query.toLowerCase().replaceAll("ё", "е");
    const tags = mentionedTags(q);
    const properties: Record<string, unknown> = { ...OLLAMA_JSON_SCHEMA.properties };
    const absent = {type:"null"};
    if (!/\d+[./-]\d+|январ|феврал|марта|апрел|мая|июн|июл|август|сентябр|октябр|ноябр|декабр/.test(q))
        properties.exact_date = absent;
    if (!/сегодня|завтра(?!\p{L})|через/u.test(q)) properties.date_offset_days = absent;
    if (!/понедельник|вторник|сред[ау]|четверг|пятниц|суббот|воскресен/.test(q)) properties.target_weekday = absent;
    // Keep time fields open even when the phrase has no digits or familiar keywords.
    const clock = {type:["string","null"], pattern:"^([01][0-9]|2[0-3]):[0-5][0-9]$"};
    properties.start_time = clock;
    properties.end_time = /(?:^|\s)(?:до|по)\s|[-–—]\s*\d/u.test(q) ? clock : absent;
    if (!/час|минут/.test(q)) properties.duration_minutes = absent;
    else if (/на\s+(?:\S+\s+)?(?:час|минут)/u.test(q))
        properties.duration_minutes = {type:"integer", minimum:30, maximum:360};
    if (!/чел|мест|люд|троих|двоих|участник|гост|студент|персон/.test(q)) properties.attendees_count = absent;
    if (/\d+\s*(чел|мест|участник|гост|студент|персон)/.test(q))
        properties.attendees_count = {type:"integer", minimum:1, maximum:200};
    if (properties.exact_date !== absent && /\d+\s+[а-я]+/.test(q))
        properties.exact_date = {type:"string",pattern:"^[0-9]{4}-[0-9]{2}-[0-9]{2}$"};
    if (properties.target_weekday !== absent)
        properties.target_weekday = {type:"integer",minimum:1,maximum:7};
    properties.equipment = tags.length
        ? {type:"array",items:{type:"string",enum:tags},maxItems:tags.length}
        : {type:"array",maxItems:0,items:{type:"string"}};
    return {...OLLAMA_JSON_SCHEMA, properties};
}

export function validateEquipment(values: unknown, allowed: readonly string[]) {
    const tags = z.array(z.string().trim().toLowerCase()).parse(values);
    if (tags.some(tag => !allowed.includes(tag))) {
        throw new AiProviderError("ИИ указал неподтверждённое оборудование. Уточните запрос.");
    }
    return [...new Set(tags)];
}

export function explicitDate(query: string, referenceDate: string) {
    const match = query.toLowerCase().match(/(?:^|\s)(\d{1,2})\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)(?:\s+(\d{4}))?(?![а-яё])/u);
    if (!match) return null;
    const stem = Object.keys(MONTHS_RU).find(key => match[2].startsWith(key));
    if (!stem) return null;
    return z.iso.date().parse([match[3] ?? referenceDate.slice(0,4), MONTHS_RU[stem], match[1].padStart(2,"0")].join("-"));
}

export function normalizeRawIntent(input: unknown, query?: string, referenceDate?: string): RawParsedIntent {
    const raw = z.record(z.string(), z.unknown()).parse(input);
    const allowed = query === undefined ? EQUIPMENT_TAGS : mentionedTags(query);
    const equipment = validateEquipment(raw.equipment === undefined ? [] : raw.equipment, allowed);
    const parsed = RawAiSchema.strict().parse({ ...raw, equipment });
    // A broad part of day has a standard interval. Preserve precise times if supplied.
    const period = query?.toLowerCase().match(/(?:^|\s)(утром|после обеда|вечером)(?=\s|[.,!?]|$)/u)?.[1];
    if (query && period && !parsed.duration_minutes
        && !/\d:\d|(?:^|\s)(?:в|с|к|до)\s+(?:\d|[а-яё]+\s+час)|полтретьего|полудн/iu.test(query)) {
        parsed.time_of_day = period === "утром" ? "morning" : period === "вечером" ? "evening" : "afternoon";
        parsed.start_time = null;
        parsed.end_time = null;
    }
    const explicit = query && referenceDate && explicitDate(query, referenceDate);
    if (explicit) {
        parsed.exact_date = explicit;
        parsed.date_offset_days = null;
        parsed.target_weekday = null;
    }
    if (!equipment.length && !Object.values(parsed).some(v => v !== null && !Array.isArray(v))) {
        throw new AiProviderError("Не удалось определить параметры встречи.");
    }
    if (!explicit && query && !parsed.exact_date && !parsed.target_weekday) {
        const dates = query.toLowerCase().match(/(?<!\p{L})(?:сегодня|завтра|послезавтра)(?!\p{L})/gu);
        if (dates?.length === 1) {
            parsed.date_offset_days = ["сегодня", "завтра", "послезавтра"].indexOf(dates[0]);
        }
    }
    if (parsed.exact_date && !z.iso.date().safeParse(parsed.exact_date).success)
        throw new AiProviderError("Некорректная дата.");
    if ([parsed.start_time, parsed.end_time].some(t => t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)))
        throw new AiProviderError("Некорректное время.");
    return parsed;
}

export async function callOllama(
    query: string,
    referenceDate = new Date().toISOString().slice(0, 10)
): Promise<RawParsedIntent> {
    const baseUrl = (process.env.OLLAMA_URL || "http://localhost:11434").replace(/\/$/, "");
    const model = process.env.OLLAMA_MODEL || "qwen2.5:7b";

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
                format: schemaFor(query),
                keep_alive: "30m",
                options: { temperature: 0, num_predict: 256, num_gpu: 0 },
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

        return normalizeRawIntent(JSON.parse(content), query, referenceDate);
    } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") {
            throw new AiTimeoutError();
        }
        if (err instanceof AiProviderError || err instanceof AiTimeoutError) {
            throw err;
        }
        throw new AiProviderError("Не удалось получить корректный ответ ИИ. Заполните форму вручную.");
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
                max_tokens: 256,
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
        return normalizeRawIntent(JSON.parse(cleaned), query, referenceDate);
    } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") {
            throw new AiTimeoutError();
        }
        if (err instanceof AiProviderError || err instanceof AiTimeoutError) {
            throw err;
        }
        throw new AiProviderError("Не удалось получить корректный ответ ИИ. Заполните форму вручную.");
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
    const mode = (process.env.AI_PROVIDER || "ollama").toLowerCase();

    if (mode === "ollama") {
        return { provider: "ollama", raw: await ollamaProvider.parse(query, referenceDate) };
    }
    if (mode === "cloud") {
        return { provider: "cloud", raw: await cloudProvider.parse(query, referenceDate) };
    }
    if (mode !== "mock") throw new AiProviderError("Неизвестный провайдер");
    return { provider: "mock", raw: await mockProvider.parse(query, referenceDate) };
}