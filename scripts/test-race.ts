import assert from "node:assert/strict";
const base = process.env.ROOMSLOT_URL || "http://localhost:3000";
const day = new Date(Date.now()+30*86400000).toISOString().slice(0,10);
const payload = {
  roomId: 1,
  title: "Тест гонки",
  organizerName: "Дудников Д.Р.",
  organizerContact: "@test",
  attendeesCount: 2,
  startAt: day + "T10:00:00+03:00",
  endAt: day + "T11:00:00+03:00",
  source: "manual",
};

async function run() {
  const {rooms} = await (await fetch(base + "/api/rooms")).json();
  payload.roomId = rooms[0].id;
  const reqs = Array.from({ length: 15 }, () =>
    fetch(base + "/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then(async r => ({status:r.status,id:(await r.json()).id}))
  );
  const results = await Promise.all(reqs);
  const statuses = results.map(r=>r.status);
  for(const r of results.filter(r=>r.status===201))
    await fetch(base + "/api/bookings/"+r.id+"/cancel",{method:"PATCH"});
  assert.equal(statuses.filter(s=>s===201).length,1);
  assert.equal(statuses.filter(s=>s===409).length,14);
  console.log("Statuses:", statuses);
  console.log("201 count:", statuses.filter((s) => s === 201).length);
  console.log("409 count:", statuses.filter((s) => s === 409).length);
}

run();
