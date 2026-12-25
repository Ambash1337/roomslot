import { db } from "../src/lib/db";
import { createBookingSafe } from "../src/lib/bookings-repo";

if (db.prepare("SELECT 1 FROM rooms UNION ALL SELECT 1 FROM bookings UNION ALL SELECT 1 FROM ai_parse_logs LIMIT 1").get()) {
  throw new Error("База уже содержит записи. Инициализация отменена без удаления данных.");
}

const rooms = [
  ["3-204", "Переговорная «Север»", "3", 2, 6, ["projector", "whiteboard"]],
  ["3-208", "Переговорная «Юг»", "3", 2, 6, ["vcs", "whiteboard"]],
  ["1-315", "Проектный кабинет", "1", 3, 12, ["projector", "whiteboard", "vcs"]],
  ["1-402", "Учебный класс А", "1", 4, 24, ["projector", "whiteboard"]],
  ["2-110", "Компьютерный класс 1", "2", 1, 20, ["computers", "projector"]],
  ["2-214", "Компьютерный класс 2", "2", 2, 24, ["computers", "projector", "whiteboard"]],
  ["3-412", "Семинарская", "3", 4, 30, ["projector", "microphone", "whiteboard"]],
  ["1-101", "Лекционная аудитория", "1", 1, 60, ["projector", "microphone", "vcs"]],
] as const;

const insertRoom = db.prepare(`
  INSERT INTO rooms (code, name, building, floor, capacity, equipment_json)
  VALUES (?, ?, ?, ?, ?, ?)
`);
const roomIds = rooms.map((r) =>
  Number(insertRoom.run(r[0], r[1], r[2], r[3], r[4], JSON.stringify(r[5])).lastInsertRowid)
);

const titles = [
  "Проектный созвон", "Семинар по базам данных", "Защита лабораторных",
  "Консультация по курсовой", "Встреча студсовета", "Практика по веб-разработке",
];
const organizers = ["Иванов П.С.", "Смирнова Е.А.", "Козлов Д.В.", "Петрова О.И."];
const slots = [
  ["09:00", "10:30"], ["11:00", "12:30"], ["13:00", "14:30"],
  ["15:00", "16:30"], ["17:00", "18:30"], ["19:00", "20:00"],
];

let created = 0;
const today = new Date();
for (let dayOffset = 0; dayOffset < 14 && created < 64; dayOffset++) {
  const d = new Date(today);
  d.setDate(today.getDate() + dayOffset);
  const dateStr = d.toISOString().slice(0, 10);
  for (let i = 0; i < roomIds.length && created < 64; i++) {
    const slot = slots[(dayOffset + i) % slots.length];
    const res = createBookingSafe({
      roomId: roomIds[i],
      title: titles[(dayOffset + i) % titles.length],
      organizerName: organizers[(dayOffset + i) % organizers.length],
      organizerContact: `@user_${(dayOffset + i) % 10}`,
      attendeesCount: Math.min(4, rooms[i][4]),
      startAt: `${dateStr}T${slot[0]}:00+03:00`,
      endAt: `${dateStr}T${slot[1]}:00+03:00`,
      source: created % 3 === 0 ? "ai" : "manual",
    });
    if (res.status === 201) created++;
  }
}
console.log(`Seed complete: ${roomIds.length} rooms, ${created} bookings`);
