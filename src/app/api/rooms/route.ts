import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { mapRoom } from "@/lib/bookings-repo";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const building = sp.get("building");
  const minCapacity = Number(sp.get("minCapacity") || 0);
  const equipmentParam = sp.get("equipment");
  const requiredEquip = equipmentParam ? equipmentParam.split(",").filter(Boolean) : [];
  const startAt = sp.get("from");
  const endAt = sp.get("to");

  if (!Number.isInteger(minCapacity) || minCapacity < 0 || Boolean(startAt) !== Boolean(endAt) ||
      (startAt && endAt && !(Date.parse(startAt) < Date.parse(endAt)))) {
    return NextResponse.json({error:{code:"BAD_FILTER",message:"Проверьте фильтры"}},{status:400});
  }
  const where: string[] = ["r.is_active = 1"];
  const params: unknown[] = [];

  if (building) {
    where.push("r.building = ?");
    params.push(building);
  }
  if (minCapacity > 0) {
    where.push("r.capacity >= ?");
    params.push(minCapacity);
  }
  if (startAt && endAt) {
    where.push(`NOT EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.room_id = r.id AND b.status = 'confirmed'
        AND b.start_at < ? AND b.end_at > ?
    )`);
    params.push(endAt, startAt);
  }

  const rows = db.prepare(`SELECT r.* FROM rooms r WHERE ${where.join(" AND ")} ORDER BY r.code`).all(...params);
  let rooms = rows.map(mapRoom);
  if (requiredEquip.length > 0) {
    rooms = rooms.filter((r) => requiredEquip.every((tag) => r.equipment.some(item => item === tag)));
  }
  return NextResponse.json({ rooms });
}
