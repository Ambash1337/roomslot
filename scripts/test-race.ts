const payload = {
  roomId: 1,
  title: "Тест гонки",
  organizerName: "Дудников Д.Р.",
  organizerContact: "@test",
  attendeesCount: 2,
  startAt: "2026-05-20T10:00:00+03:00",
  endAt: "2026-05-20T11:00:00+03:00",
  source: "manual",
};

async function run() {
  const reqs = Array.from({ length: 15 }, () =>
    fetch("http://localhost:3000/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => r.status)
  );
  const statuses = await Promise.all(reqs);
  console.log("Statuses:", statuses);
  console.log("201 count:", statuses.filter((s) => s === 201).length);
  console.log("409 count:", statuses.filter((s) => s === 409).length);
}

run();
