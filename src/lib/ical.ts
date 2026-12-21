function esc(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

function localDt(iso: string) {
  return iso.slice(0, 19).replace(/[-:]/g, "");
}

export function buildIcalEvent(b: {
  id: number;
  title: string;
  roomCode: string;
  building: string;
  organizerName: string;
  startAt: string;
  endAt: string;
}) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//RoomSlot//REU//RU",
    "BEGIN:VEVENT",
    `UID:booking-${b.id}@roomslot.local`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=Europe/Moscow:${localDt(b.startAt)}`,
    `DTEND;TZID=Europe/Moscow:${localDt(b.endAt)}`,
    `SUMMARY:${esc(b.title)}`,
    `LOCATION:${esc(`Корпус ${b.building}, ауд. ${b.roomCode}`)}`,
    `DESCRIPTION:${esc(`Организатор: ${b.organizerName}`)}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
