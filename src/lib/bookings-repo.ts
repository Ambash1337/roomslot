import { db } from "./db";
import type { BookingPayload, Room } from "@/types/domain";

export function mapRoom(value: unknown): Room {
  const row = value as Omit<Room, "equipment" | "isActive"> & { equipment_json: string; is_active: number };
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    building: row.building,
    floor: row.floor,
    capacity: row.capacity,
    equipment: JSON.parse(row.equipment_json),
    isActive: Boolean(row.is_active),
  };
}

export function findFreeAlternatives(
  startAt: string,
  endAt: string,
  minCapacity: number,
  excludeRoomId: number
): Room[] {
  const rows = db.prepare(`
    SELECT r.* FROM rooms r
    WHERE r.is_active = 1
      AND r.id != ?
      AND r.capacity >= ?
      AND NOT EXISTS (
        SELECT 1 FROM bookings b
        WHERE b.room_id = r.id
          AND b.status = 'confirmed'
          AND b.start_at < ?
          AND b.end_at > ?
      )
    ORDER BY r.capacity ASC
    LIMIT 3
  `).all(excludeRoomId, minCapacity, endAt, startAt);
  return rows.map(mapRoom);
}

const createBookingTx = db.transaction((payload: BookingPayload) => {
  const room = db.prepare(
    "SELECT id, code, capacity FROM rooms WHERE id = ? AND is_active = 1"
  ).get(payload.roomId) as { id: number; code: string; capacity: number } | undefined;

  if (!room) return { status: 404 as const, message: "Аудитория не найдена" };
  if (payload.attendeesCount > room.capacity) {
    return { status: 400 as const, message: `Вместимость ауд. ${room.code}: до ${room.capacity}` };
  }

  const conflict = db.prepare(`
    SELECT id, title, start_at, end_at FROM bookings
    WHERE room_id = ? AND status = 'confirmed'
      AND start_at < ? AND end_at > ?
    LIMIT 1
  `).get(payload.roomId, payload.endAt, payload.startAt);

  if (conflict) {
    return {
      status: 409 as const,
      conflict,
      alternatives: findFreeAlternatives(
        payload.startAt, payload.endAt, payload.attendeesCount, payload.roomId
      ),
    };
  }

  const info = db.prepare(`
    INSERT INTO bookings (room_id, title, organizer_name, organizer_contact,
      attendees_count, start_at, end_at, status, source, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?)
  `).run(
    payload.roomId, payload.title, payload.organizerName, payload.organizerContact,
    payload.attendeesCount, payload.startAt, payload.endAt,
    payload.source, new Date().toISOString()
  );

  return { status: 201 as const, id: Number(info.lastInsertRowid) };
});

export function createBookingSafe(payload: BookingPayload) {
  return createBookingTx.immediate(payload);
}
