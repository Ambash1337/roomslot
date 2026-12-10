import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { mapRoom } from "@/lib/bookings-repo";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const roomId = Number(id);
  if (!Number.isInteger(roomId)) {
    return NextResponse.json({ error: { code: "BAD_ID", message: "Некорректный id" } }, { status: 400 });
  }
  const row = db.prepare("SELECT * FROM rooms WHERE id = ? AND is_active = 1").get(roomId);
  if (!row) {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Аудитория не найдена" } }, { status: 404 });
  }
  const bookings = db.prepare(`
    SELECT id, room_id AS roomId, title, organizer_name AS organizerName,
           organizer_contact AS organizerContact, attendees_count AS attendeesCount,
           start_at AS startAt, end_at AS endAt, status, source, created_at AS createdAt
    FROM bookings
    WHERE room_id = ? AND status = 'confirmed'
    ORDER BY start_at ASC
  `).all(roomId);

  return NextResponse.json({ room: mapRoom(row), bookings });
}
