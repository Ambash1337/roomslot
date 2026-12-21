import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function PATCH(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const bookingId = Number(id);
  const existing = db.prepare("SELECT id, status FROM bookings WHERE id = ?").get(bookingId) as
    | { id: number; status: string }
    | undefined;

  if (!existing) {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Бронь не найдена" } }, { status: 404 });
  }
  if (existing.status === "canceled") {
    return NextResponse.json({ error: { code: "ALREADY_CANCELED", message: "Бронь уже отменена" } }, { status: 409 });
  }
  db.prepare("UPDATE bookings SET status = 'canceled' WHERE id = ?").run(bookingId);
  return NextResponse.json({ ok: true, id: bookingId });
}
