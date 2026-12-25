import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRawIntent } from "../src/lib/ai/provider";
import { CreateBookingSchema } from "../src/lib/validators";
import { resolveBookingDate } from "../src/lib/ai/date-resolver";

const query = "Завтра с проектором";
for (const [name, equipment] of Object.entries({
  "лишний разрешённый тег": ["microphone"], "не массив": "projector",
  "пустой ответ": [], "неизвестные слова": ["стол", "стул"]
})) {
  test(name, () => assert.throws(() => normalizeRawIntent({equipment},query)));
}
test("регистр, пробелы, дубликаты и словоформы", () =>
  assert.deepEqual(normalizeRawIntent({equipment:[" PROJECTOR ", "projector"]},query).equipment, ["projector"]));
test("пустое оборудование при известной дате", () =>
  assert.equal(normalizeRawIntent({date_offset_days:0,equipment:[]}, "сегодня").date_offset_days,0));
test("смена года", () => assert.equal(resolveBookingDate({date_offset_days:1},"2026-12-31"),"2027-01-01"));
test("неверная дата и время", () => {
  for (const raw of [{exact_date:"2026-02-31"},{start_time:"25:80"},{}]) assert.throws(()=>normalizeRawIntent(raw));
});
test("границы рабочего дня", () => {
  const b={roomId:1,title:"Урок",organizerName:"Анна",organizerContact:"@anna",attendeesCount:3,startAt:"2026-12-25T20:30:00+03:00",endAt:"2026-12-25T21:00:00+03:00"};
  assert.ok(CreateBookingSchema.safeParse(b).success);
  assert.ok(!CreateBookingSchema.safeParse({...b,endAt:b.endAt.replace("21:00","21:30")}).success);
});
test("сбой и некорректный JSON через сервер", async t => {
  process.env.DATABASE_PATH = ":memory:";
  process.env.AI_PROVIDER = "ollama";
  const { POST } = await import("../src/app/api/ai/parse/route");
  const { NextRequest } = await import("next/server");
  for (const content of ['not json', null]) {
    const stub = t.mock.method(globalThis,"fetch",async () => {
      if (!content) throw new Error("offline");
      return Response.json({message:{content}});
    });
    const res=await POST(new NextRequest("http://localhost/api/ai/parse",{method:"POST",body:JSON.stringify({query})}));
    console.log(content, res.status, await res.json());
    assert.equal(res.status,503);
    stub.mock.restore();
  }
});

test("встык, конфликт, альтернативы, отмена и повторная бронь", async () => {
  process.env.DATABASE_PATH = ":memory:";
  const {db}=await import("../src/lib/db");
  const {createBookingSafe}=await import("../src/lib/bookings-repo");
  for(let id=1; id<=6; id++) db.prepare("INSERT INTO rooms(id,code,name,building,floor,capacity) VALUES(?,?,?,?,?,?)").run(id,String(id),"Класс","1",1,id===2?2:8);
  const payload = {roomId:1,title:"Семинар",organizerName:"Анна",organizerContact:"@test",attendeesCount:4,source:"manual" as const};
  const book=(start:string,end:string)=>createBookingSafe({...payload,startAt:"2027-01-02T"+start+":00+03:00",endAt:"2027-01-02T"+end+":00+03:00"});
  assert.equal(book("12:00","13:00").status,201);
  assert.equal(book("13:00","14:00").status,201);
  const conflict=book("12:30","13:30");
  assert.equal(conflict.status,409);
  assert.equal(conflict.alternatives.length,3);
  assert.ok(conflict.alternatives.every(r=>r.id>2));
  db.prepare("UPDATE bookings SET status='canceled' WHERE room_id=1").run();
  assert.equal(book("12:30","13:30").status,201);
});
test("экспорт с кириллицей, экранированием и переносами", async () => {
  const {buildIcalEvent}=await import("../src/lib/ical");
  const ics=buildIcalEvent({id:1,title:"Тест, "+"я".repeat(90),roomCode:"1",building:"3",organizerName:"Анна",startAt:"2027-01-02T12:00:00+03:00",endAt:"2027-01-02T13:00:00+03:00"});
  assert.ok(ics.includes("BEGIN:VTIMEZONE"));
  assert.ok(ics.includes("Тест\\,"));
  assert.ok(ics.split("\r\n").every(line=>Buffer.byteLength(line)<=75));
});

test("явная дата из фразы имеет приоритет", () => {
  const result = normalizeRawIntent({exact_date:"2026-04-15"}, "20 апреля в 12", "2026-04-15");
  assert.equal(result.exact_date,"2026-04-20");
  assert.throws(()=>normalizeRawIntent({}, "31 февраля", "2026-04-15"));
});

test("ё заменяется на е во фразе", () => {
  assert.deepEqual(normalizeRawIntent({equipment:["projector"]}, "С ПРОЁКТОРОМ").equipment, ["projector"]);
});

test("Свободная фраза допускает время без цифр и не подменяет дату", async () => {
  const {schemaFor} = await import("../src/lib/ai/provider");
  for (const phrase of ["после завтрака", "после ужина", "на закате", "к концу рабочего дня"]) {
    const {properties} = schemaFor(phrase);
    assert.deepEqual(properties.date_offset_days, {type:"null"});
    assert.notDeepEqual(properties.start_time, {type:"null"});
    assert.notDeepEqual(properties.time_of_day, {type:"null"});
    assert.equal(normalizeRawIntent({start_time:"18:30"}, phrase).start_time,"18:30");
  }
  assert.equal(normalizeRawIntent({start_time:"10:00"}, "после завтрака").date_offset_days,null);
  assert.equal(normalizeRawIntent({start_time:"10:00"}, "завтра после завтрака").date_offset_days,1);
  assert.equal(normalizeRawIntent({date_offset_days:0}, "лекция завтра в 12").date_offset_days,1);
  assert.notDeepEqual(schemaFor("завтра после завтрака").properties.date_offset_days, {type:"null"});
  assert.equal(normalizeRawIntent({start_time:"18:00",time_of_day:"evening"}, "вечером в 18:00").start_time,"18:00");
});

test("Общий интервал после обеда применяется и при пропуске time_of_day моделью", () => {
  const result = normalizeRawIntent({start_time:"14:30"}, "завтра после обеда на 4 человека с проектором");
  assert.equal(result.time_of_day, "afternoon");
  assert.equal(result.start_time, null);
  assert.equal(normalizeRawIntent({start_time:"15:00"}, "после обеда в 15:00").start_time,"15:00");
});

test("Запрос Ollama использует CPU, поздняя встреча ограничена закрытием", async t => {
  process.env.DATABASE_PATH = ":memory:";
  process.env.AI_PROVIDER = "ollama";
  const { POST } = await import("../src/app/api/ai/parse/route");
  const { NextRequest } = await import("next/server");
  let gpu;
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    gpu = JSON.parse(String(init.body)).options.num_gpu;
    return Response.json({message:{content:JSON.stringify({start_time:"20:30"})}});
  });
  const res = await POST(new NextRequest("http://localhost/api/ai/parse", {
    method: "POST", body: JSON.stringify({query:"Сегодня в 20:30"})
  }));
  assert.equal(gpu, 0);
  assert.equal(res.status, 200);
  const {parsed} = await res.json();
  assert.equal(parsed.endTime, "21:00");
  assert.match(parsed.assumptions.join(" "), /30 мин/);
  assert.doesNotMatch(parsed.assumptions.join(" "), /60 минут/);
});

test("Обратные и нулевые интервалы не превращаются в бронь на полчаса", async t => {
  process.env.DATABASE_PATH = ":memory:";
  process.env.AI_PROVIDER = "ollama";
  const { POST } = await import("../src/app/api/ai/parse/route");
  const { NextRequest } = await import("next/server");
  const send = (query: string) => POST(new NextRequest("http://localhost/api/ai/parse", {
    method: "POST", body: JSON.stringify({ query }),
  }));
  const stub = t.mock.method(globalThis, "fetch", async () =>
    Response.json({message:{content:JSON.stringify({start_time:"18:00",end_time:"17:00"})}}));
  for (const query of ["Завтра с 18:00 до 17:00", "18:00–18:00", "с 10:00 по 9:30"]) {
    const res = await send(query);
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, "INVALID_INTERVAL");
  }
  assert.equal(stub.mock.callCount(), 0);
  const reverse = await send("завтра с шести вечера до пяти вечера");
  assert.equal(reverse.status, 400);
  assert.equal((await reverse.json()).error.code, "INVALID_INTERVAL");
  assert.equal(stub.mock.callCount(), 1);
  stub.mock.mockImplementation(async () =>
    Response.json({message:{content:JSON.stringify({start_time:"09:30",end_time:"10:00"})}}));
  const valid = await send("завтра с 9:30 до 10:00");
  assert.equal(valid.status, 200);
  const { parsed } = await valid.json();
  assert.deepEqual([parsed.startTime, parsed.endTime], ["09:30", "10:00"]);
});
