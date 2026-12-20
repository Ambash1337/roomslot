import type { AiParseResult, EquipmentTag } from "../src/types/domain";

interface EvalCase {
    id: number;
    query: string;
    expected: {
        date: string;
        startTime: string;
        endTime: string;
        attendeesCount: number | null;
        equipment: EquipmentTag[];
    };
}

const REFERENCE_DATE = "2026-04-15"; // среда, как в таблице 6 пояснительной записки
const API_URL = process.env.EVAL_API_URL || "http://localhost:3000/api/ai/parse";

const CASES: EvalCase[] = [
    {
        id: 1,
        query: "завтра после обеда на 4 человека с проектором",
        expected: {
            date: "2026-04-16",
            startTime: "14:00",
            endTime: "15:30",
            attendeesCount: 4,
            equipment: ["projector"],
        },
    },
    {
        id: 2,
        query: "в пятницу с 10 до 12 на 15 человек с доской",
        expected: {
            date: "2026-04-17",
            startTime: "10:00",
            endTime: "12:00",
            attendeesCount: 15,
            equipment: ["whiteboard"],
        },
    },
    {
        id: 3,
        query: "сегодня в 18:00 на час переговорка на 6 мест",
        expected: {
            date: "2026-04-15",
            startTime: "18:00",
            endTime: "19:00",
            attendeesCount: 6,
            equipment: [],
        },
    },
    {
        id: 4,
        query: "послезавтра утром класс с компьютерами на 20 чел",
        expected: {
            date: "2026-04-17",
            startTime: "10:00",
            endTime: "11:30",
            attendeesCount: 20,
            equipment: ["computers"],
        },
    },
    {
        id: 5,
        query: "20 апреля с 13:30 до 15:00 с ВКС на 8 человек",
        expected: {
            date: "2026-04-20",
            startTime: "13:30",
            endTime: "15:00",
            attendeesCount: 8,
            equipment: ["vcs"],
        },
    },
    {
        id: 6,
        query: "в понедельник на два часа с 11:00 проектор и доска",
        expected: {
            date: "2026-04-20",
            startTime: "11:00",
            endTime: "13:00",
            attendeesCount: null,
            equipment: ["projector", "whiteboard"],
        },
    },
    {
        id: 7,
        query: "завтра вечером с 17 до 19 на 10 человек с микрофоном",
        expected: {
            date: "2026-04-16",
            startTime: "17:00",
            endTime: "19:00",
            attendeesCount: 10,
            equipment: ["microphone"],
        },
    },
    {
        id: 8,
        query: "в четверг на полтора часа с 9 утра, 5 человек",
        expected: {
            date: "2026-04-16",
            startTime: "09:00",
            endTime: "10:30",
            attendeesCount: 5,
            equipment: [],
        },
    },
    {
        id: 9,
        query: "большая лекционная на 50 человек завтра в 12",
        expected: {
            date: "2026-04-16",
            startTime: "12:00",
            endTime: "13:00",
            attendeesCount: 50,
            equipment: [],
        },
    },
    {
        id: 10,
        query: "в субботу с 15 до 16:30 для созвона по зуму на троих",
        expected: {
            date: "2026-04-18",
            startTime: "15:00",
            endTime: "16:30",
            attendeesCount: 3,
            equipment: ["vcs"],
        },
    },
    {
        id: 11,
        query: "послезавтра часов в 16 на 12 человек с экраном",
        expected: {
            date: "2026-04-17",
            startTime: "16:00",
            endTime: "17:00",
            attendeesCount: 12,
            equipment: ["projector"],
        },
    },
    {
        id: 12,
        query: "через два дня с полтретьего до четырех на 7 мест",
        expected: {
            date: "2026-04-17",
            startTime: "14:30",
            endTime: "16:00",
            attendeesCount: 7,
            equipment: [],
        },
    },
];

function sameEquipment(a: EquipmentTag[], b: EquipmentTag[]): boolean {
    const s1 = [...new Set(a)].sort();
    const s2 = [...new Set(b)].sort();
    return s1.length === s2.length && s1.every((item, idx) => item === s2[idx]);
}

async function run() {
    let exactMatches = 0;
    let fieldMatches = 0;
    const totalFields = CASES.length * 4;
    const rows: Array<Record<string, string | number>> = [];

    for (const tc of CASES) {
        const res = await fetch(API_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                query: tc.query,
                referenceDate: REFERENCE_DATE,
            }),
        });

        if (!res.ok) {
            rows.push({
                "#": tc.id,
                status: `HTTP ${res.status}`,
                score: "0/4",
                provider: "-",
                ms: 0,
            });
            continue;
        }

        const data = (await res.json()) as AiParseResult;
        const p = data.parsed;

        const dateOk = p.date === tc.expected.date;
        const timeOk =
            p.startTime === tc.expected.startTime && p.endTime === tc.expected.endTime;
        const capOk = p.attendeesCount === tc.expected.attendeesCount;
        const eqOk = sameEquipment(p.equipment, tc.expected.equipment);

        const score = [dateOk, timeOk, capOk, eqOk].filter(Boolean).length;
        fieldMatches += score;
        if (score === 4) exactMatches += 1;

        rows.push({
            "#": tc.id,
            date: dateOk ? "OK" : `${p.date} != ${tc.expected.date}`,
            time: timeOk
                ? "OK"
                : `${p.startTime}-${p.endTime} != ${tc.expected.startTime}-${tc.expected.endTime}`,
            cap: capOk ? "OK" : `${p.attendeesCount} != ${tc.expected.attendeesCount}`,
            equip: eqOk ? "OK" : `[${p.equipment}] != [${tc.expected.equipment}]`,
            score: `${score}/4`,
            provider: data.provider,
            ms: data.latencyMs,
        });
    }

    console.table(rows);
    console.log(
        `Exact matches: ${exactMatches}/${CASES.length} (${((exactMatches / CASES.length) * 100).toFixed(1)}%)`
    );
    console.log(
        `Field accuracy: ${fieldMatches}/${totalFields} (${((fieldMatches / totalFields) * 100).toFixed(1)}%)`
    );
}

run().catch((err) => {
    console.error("Eval failed:", err);
    process.exit(1);
});