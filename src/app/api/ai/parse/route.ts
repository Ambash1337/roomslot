import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { mapRoom } from "@/lib/bookings-repo";
import { resolveBookingDate } from "@/lib/ai/date-resolver";
import {
    AiProviderError,
    AiTimeoutError,
    parseWithProvider,
    type RawParsedIntent,
} from "@/lib/ai/provider";
import { aiParseCache, buildAiCacheKey } from "@/lib/ai/cache";
import type { AiParseResult, Room } from "@/types/domain";

const WORK_START_MIN = 8 * 60;
const WORK_END_MIN = 21 * 60;

function getMoscowDateIso(): string {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Europe/Moscow",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(new Date());
}

function toMinutes(hm: string): number {
    const [h, m] = hm.split(":").map(Number);
    return h * 60 + m;
}

function invalidInterval() {
    return NextResponse.json({
        error: {
            code: "INVALID_INTERVAL",
            message: "Время окончания должно быть позже начала. Уточните интервал, например с 18:00 до 19:00.",
        },
    }, { status: 400 });
}

function fromMinutes(total: number): string {
    const clamped = Math.max(WORK_START_MIN, Math.min(WORK_END_MIN, total));
    const h = Math.floor(clamped / 60);
    const m = clamped % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function roundToHalfHour(total: number): number {
    return Math.round(total / 30) * 30;
}

function buildParsedIntent(
    raw: RawParsedIntent,
    refDate: string
): AiParseResult["parsed"] {
    const assumptions: string[] = [];
    const date = resolveBookingDate(raw, refDate);

    if (
        !raw.exact_date &&
        raw.date_offset_days === null &&
        raw.target_weekday === null
    ) {
        assumptions.push(`Дата не указана — выбрана текущая дата (${date})`);
    }

    let startTime: string;
    let endTime: string;

    if (raw.start_time && raw.end_time) {
        const startMin = roundToHalfHour(toMinutes(raw.start_time));
        const endMin = roundToHalfHour(toMinutes(raw.end_time));
        startTime = fromMinutes(startMin);
        endTime = fromMinutes(Math.max(startMin + 30, endMin));
    } else if (raw.start_time) {
        const startMin = roundToHalfHour(toMinutes(raw.start_time));
        const duration = raw.duration_minutes ?? 60;
        startTime = fromMinutes(startMin);
        endTime = fromMinutes(startMin + roundToHalfHour(duration));
        const actual = toMinutes(endTime) - toMinutes(startTime);
        if (actual < duration && endTime === "21:00") {
            assumptions.push(`До закрытия в 21:00 доступно только ${actual} мин. Проверьте длительность.`);
        } else if (raw.duration_minutes === null) {
            assumptions.push("Длительность не указана — установлено 60 минут");
        }
    } else if (raw.time_of_day === "morning") {
        startTime = "10:00";
        endTime = "11:30";
        assumptions.push("Интервал «утром» установлен как 10:00–11:30");
    } else if (raw.time_of_day === "afternoon") {
        startTime = "14:00";
        endTime = "15:30";
        assumptions.push("Интервал «после обеда» установлен как 14:00–15:30");
    } else if (raw.time_of_day === "evening") {
        startTime = "17:30";
        endTime = "19:00";
        assumptions.push("Интервал «вечером» установлен как 17:30–19:00");
    } else {
        startTime = "10:00";
        endTime = "11:00";
        assumptions.push("Время не указано — установлен интервал 10:00–11:00");
    }

    if (raw.start_time) {
        assumptions.push(`ИИ предложил начало в ${startTime} по Москве. Проверьте время перед бронированием.`);
    }
    return {
        date,
        startTime,
        endTime,
        attendeesCount: raw.attendees_count,
        equipment: raw.equipment,
        assumptions,
    };
}

function findRecommendedRoom(parsed: AiParseResult["parsed"]): Room | null {
    const startAt = `${parsed.date}T${parsed.startTime}:00+03:00`;
    const endAt = `${parsed.date}T${parsed.endTime}:00+03:00`;
    const minCapacity = parsed.attendeesCount ?? 1;

    const rows = db
        .prepare(
            `
      SELECT r.* FROM rooms r
      WHERE r.is_active = 1
        AND r.capacity >= ?
        AND NOT EXISTS (
          SELECT 1 FROM bookings b
          WHERE b.room_id = r.id
            AND b.status = 'confirmed'
            AND b.start_at < ?
            AND b.end_at > ?
        )
      ORDER BY r.capacity ASC, r.code ASC
    `
        )
        .all(minCapacity, endAt, startAt);

    const candidates = rows.map(mapRoom);
    if (parsed.equipment.length === 0) {
        return candidates[0] ?? null;
    }

    return (
        candidates.find((room) =>
            parsed.equipment.every((tag) => room.equipment.includes(tag))
        ) ?? null
    );
}

function logAiParse(params: {
    rawQuery: string;
    parsedJson: string | null;
    matchedRoomId: number | null;
    provider: string;
    latencyMs: number;
    status: "ok" | "timeout" | "error";
}): void {
    try {
        db.prepare(
            `
      INSERT INTO ai_parse_logs (
        raw_query, parsed_json, matched_room_id, provider, latency_ms, status, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `
        ).run(
            params.rawQuery,
            params.parsedJson,
            params.matchedRoomId,
            params.provider,
            params.latencyMs,
            params.status,
            new Date().toISOString()
        );
    } catch {
        // Ошибка логирования не должна ломать ответ пользователю
    }
}

export async function POST(req: NextRequest) {
    const startedAt = Date.now();
    const body = (await req.json().catch(() => null)) as {
        query?: unknown;
        referenceDate?: unknown;
    } | null;

    const rawQuery = typeof body?.query === "string" ? body.query.trim() : "";
    if (!rawQuery) {
        return NextResponse.json(
            {
                error: {
                    code: "VALIDATION_ERROR",
                    message: "Поле query не должно быть пустым",
                },
            },
            { status: 400 }
        );
    }

    if (rawQuery.length > 250) {
        return NextResponse.json(
            {
                error: {
                    code: "VALIDATION_ERROR",
                    message: "Максимальная длина запроса — 250 символов",
                },
            },
            { status: 400 }
        );
    }

    // Reject an explicit reversed range even if the model would omit or change its end.
    const range = rawQuery.match(/(?<!\d)([01]?\d:[0-5]\d)\s*(?:до|по|[-–—])\s*([01]?\d:[0-5]\d)(?!\d)/iu);
    if (range && toMinutes(range[2]) <= toMinutes(range[1])) return invalidInterval();

    const refDate =
        typeof body?.referenceDate === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(body.referenceDate)
            ? body.referenceDate
            : getMoscowDateIso();

    const cacheKey = (process.env.AI_PROVIDER || "ollama") + ":" + buildAiCacheKey(refDate, rawQuery);
    const cached = aiParseCache.get(cacheKey);

    if (cached) {
        const recommendedRoom = findRecommendedRoom(cached);
        const latencyMs = Date.now() - startedAt;

        logAiParse({
            rawQuery,
            parsedJson: JSON.stringify(cached),
            matchedRoomId: recommendedRoom?.id ?? null,
            provider: "cache",
            latencyMs,
            status: "ok",
        });

        const response: AiParseResult = {
            provider: "cache",
            latencyMs,
            parsed: cached,
            recommendedRoom,
        };
        return NextResponse.json(response);
    }

    const configuredProvider = (process.env.AI_PROVIDER || "ollama").toLowerCase();

    try {
        const { provider, raw } = await parseWithProvider(rawQuery, refDate);
        if (raw.start_time && raw.end_time && toMinutes(raw.end_time) <= toMinutes(raw.start_time)) {
            return invalidInterval();
        }
        const parsed = buildParsedIntent(raw, refDate);
        if (parsed.startTime < "08:00" || parsed.endTime > "21:00" || parsed.endTime <= parsed.startTime)
            throw new AiProviderError("Уточните время в пределах 08:00–21:00.");
        aiParseCache.set(cacheKey, parsed);

        const recommendedRoom = findRecommendedRoom(parsed);
        const latencyMs = Date.now() - startedAt;

        logAiParse({
            rawQuery,
            parsedJson: JSON.stringify(parsed),
            matchedRoomId: recommendedRoom?.id ?? null,
            provider,
            latencyMs,
            status: "ok",
        });

        const response: AiParseResult = {
            provider,
            latencyMs,
            parsed,
            recommendedRoom,
        };
        return NextResponse.json(response);
    } catch (err: unknown) {
        const latencyMs = Date.now() - startedAt;

        if (err instanceof AiTimeoutError) {
            logAiParse({
                rawQuery,
                parsedJson: null,
                matchedRoomId: null,
                provider: configuredProvider,
                latencyMs,
                status: "timeout",
            });
            return NextResponse.json(
                {
                    error: {
                        code: "AI_TIMEOUT",
                        message:
                            "ИИ-модуль не успел обработать запрос вовремя. Попробуйте ещё раз или заполните форму вручную.",
                    },
                },
                { status: 504 }
            );
        }

        logAiParse({
            rawQuery,
            parsedJson: null,
            matchedRoomId: null,
            provider: configuredProvider,
            latencyMs,
            status: "error",
        });

        const message =
            err instanceof AiProviderError
                ? err.message
                : "ИИ-модуль временно недоступен. Вы можете забронировать аудиторию вручную.";

        return NextResponse.json(
            {
                error: {
                    code: "AI_UNAVAILABLE",
                    message,
                },
            },
            { status: 503 }
        );
    }
}