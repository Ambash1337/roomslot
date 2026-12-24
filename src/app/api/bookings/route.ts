import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { CreateBookingSchema } from "@/lib/validators";
import { createBookingSafe } from "@/lib/bookings-repo";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const roomId = sp.get("roomId");
  const from = sp.get("from");
  const to = sp.get("to");
  const status = sp.get("status");

  if ((roomId && (!Number.isInteger(Number(roomId)) || Number(roomId) <= 0)) ||
      (status && !["all","confirmed","canceled"].includes(status)) ||
      (from && !Number.isFinite(Date.parse(from))) || (to && !Number.isFinite(Date.parse(to))) ||
      (from && to && Date.parse(from) >= Date.parse(to))) {
    return NextResponse.json({error:{code:"BAD_FILTER",message:"Проверьте период и статус"}},{status:400});
  }
  const where: string[] = ["1=1"];
  const params: unknown[] = [];
  if (roomId) { where.push("b.room_id = ?"); params.push(Number(roomId)); }
  if (from) { where.push("b.end_at > ?"); params.push(from); }
  if (to) { where.push("b.start_at < ?"); params.push(to); }
  if (status && status !== "all") { where.push("b.status = ?"); params.push(status); }

  const bookings = db.prepare(`
    SELECT b.id, b.room_id AS roomId, r.code AS roomCode, r.name AS roomName,
           b.title, b.organizer_name AS organizerName, b.organizer_contact AS organizerContact,
           b.attendees_count AS attendeesCount, b.start_at AS startAt, b.end_at AS endAt,
           b.status, b.source, b.created_at AS createdAt
    FROM bookings b
    JOIN rooms r ON r.id = b.room_id
    WHERE ${where.join(" AND ")}
    ORDER BY b.start_at ASC
  `).all(...params);

  return NextResponse.json({ bookings });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = CreateBookingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Ошибка заполнения полей", details: parsed.error.flatten() } },
      { status: 400 }
    );
  }
  const result = createBookingSafe(parsed.data);
  if (result.status === 404 || result.status === 400) {
    return NextResponse.json({ error: { code: "BOOKING_ERROR", message: result.message } }, { status: result.status });
  }
  if (result.status === 409) {
    return NextResponse.json(
      {
        error: { code: "BOOKING_CONFLICT", message: "Выбранная аудитория занята в это время" },
        conflict: result.conflict,
        alternatives: result.alternatives,
      },
      { status: 409 }
    );
  }
  return NextResponse.json({ id: result.id }, { status: 201 });
}
