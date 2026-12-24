import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { buildIcalEvent } from "@/lib/ical";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const bookingId = Number(id);
  if (!Number.isInteger(bookingId) || bookingId <= 0) {
    return NextResponse.json(
      { error: { code: "BAD_ID", message: "Некорректный id" } },
      { status: 400 }
    );
  }

  const booking = db
    .prepare(
      `SELECT b.id, b.title, r.code AS roomCode, r.building,
              b.organizer_name AS organizerName, b.start_at AS startAt, b.end_at AS endAt
       FROM bookings b
       JOIN rooms r ON r.id = b.room_id
       WHERE b.id = ? AND b.status = 'confirmed'`
    )
    .get(bookingId) as
    | {
        id: number;
        title: string;
        roomCode: string;
        building: string;
        organizerName: string;
        startAt: string;
        endAt: string;
      }
    | undefined;

  if (!booking) {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: "Бронь не найдена" } },
      { status: 404 }
    );
  }

  const ics = buildIcalEvent(booking);
  return new NextResponse(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="booking-${bookingId}.ics"`,
    },
  });
}
