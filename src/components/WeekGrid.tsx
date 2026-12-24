"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api-client";
import { isoToGridRows, SLOTS } from "@/lib/calendar-utils";
import type { Booking, Room } from "@/types/domain";

const MOSCOW_TIME_ZONE = "Europe/Moscow";

function moscowDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: MOSCOW_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

function shiftDate(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function mondayOf(dateKey: string) {
  const weekday = new Date(`${dateKey}T00:00:00Z`).getUTCDay();
  return shiftDate(dateKey, -((weekday + 6) % 7));
}

function dayLabel(dateKey: string, weekday: "short" | "long" = "short") {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: MOSCOW_TIME_ZONE,
    weekday,
    day: "numeric",
    month: "short",
  }).format(new Date(`${dateKey}T12:00:00+03:00`));
}

function slotIso(dateKey: string, time: string) {
  return `${dateKey}T${time}:00+03:00`;
}

function slotEnd(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  const total = hour * 60 + minute + 30;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function bookingHref(roomId: string, dateKey: string, time: string) {
  const params = new URLSearchParams({ date: dateKey, start: time });
  if (roomId !== "all") params.set("roomId", roomId);
  return `/book?${params.toString()}`;
}

export default function WeekGrid() {
  const [selectedDay, setSelectedDay] = useState(() => moscowDateKey());
  const weekStart = mondayOf(selectedDay);
  const [selectedRoom, setSelectedRoom] = useState("all");
  const [rooms, setRooms] = useState<Room[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [roomsError, setRoomsError] = useState(false);
  const [bookingsError, setBookingsError] = useState(false);
  const [loading, setLoading] = useState(true);

  const weekDays = Array.from({ length: 7 }, (_, index) => shiftDate(weekStart, index));
  const weekEnd = weekDays[weekDays.length - 1];

  useEffect(() => {
    let active = true;
    api
      .getRooms()
      .then((result) => {
        if (active) setRooms(result.rooms);
      })
      .catch(() => {
        if (active) setRoomsError(true);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      from: slotIso(weekStart, "00:00"),
      to: slotIso(weekEnd, "23:59"),
      status: "confirmed",
    });
    if (selectedRoom !== "all") params.set("roomId", selectedRoom);


    api
      .getBookings(params, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setBookings(result.bookings); })
      .catch((error: unknown) => {
        if (controller.signal.aborted || (error instanceof DOMException && error.name === "AbortError")) return;
        setBookingsError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [selectedRoom, weekEnd, weekStart]);

  function moveWeek(offset: number) {
    const nextWeek = shiftDate(selectedDay, offset * 7);
    setLoading(true);
    setBookingsError(false);
    setSelectedDay(nextWeek);
  }

  return (
    <section aria-labelledby="week-grid-title" className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-blue-700">Занятость аудиторий</p>
          <h2 id="week-grid-title" className="mt-1 text-2xl font-bold text-slate-950">
            Неделя {dayLabel(weekStart, "long")} — {dayLabel(weekEnd, "long")}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => moveWeek(-1)}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Предыдущая неделя
          </button>
          <button
            type="button"
            onClick={() => moveWeek(1)}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Следующая неделя
          </button>
          <label className="sr-only" htmlFor="calendar-room">
            Выбрать аудиторию
          </label>
          <select
            id="calendar-room"
            value={selectedRoom}
            onChange={(event) => { setLoading(true); setBookingsError(false); setSelectedRoom(event.target.value); }}
            className="min-h-11 min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
          >
            <option value="all">Все аудитории</option>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.code} · {room.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {roomsError && (
        <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          Не удалось загрузить список аудиторий.
        </p>
      )}
      {bookingsError && (
        <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          Не удалось загрузить бронирования для этой недели.
        </p>
      )}

      {loading && <p role="status">Загружаем расписание…</p>}
      {!loading && !bookingsError && !roomsError && rooms.length > 0 && <>
      <div
        aria-busy={loading}
        className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm md:block"
      >
        <div
          className="grid min-w-[980px]"
          style={{
            gridTemplateColumns: "4.5rem repeat(7, minmax(8rem, 1fr))",
            gridTemplateRows: "3rem repeat(26, minmax(2.5rem, auto))",
          }}
        >
          <div
            className="sticky left-0 z-30 flex items-center justify-center border-b border-r border-slate-200 bg-white text-xs font-semibold text-slate-500"
            style={{ gridColumn: 1, gridRow: 1 }}
          >
            Время
          </div>
          {weekDays.map((dateKey, dayIndex) => (
            <div
              key={dateKey}
              className="flex items-center justify-center border-b border-r border-slate-200 bg-slate-50 px-2 text-sm font-semibold text-slate-800"
              style={{ gridColumn: dayIndex + 2, gridRow: 1 }}
            >
              {dayLabel(dateKey, "long")}
            </div>
          ))}

          {SLOTS.map((time, slotIndex) => (
            <div
              key={time}
              className={`sticky left-0 z-20 flex items-start justify-center border-b border-r border-slate-200 bg-white pt-1 text-xs text-slate-500 ${slotIndex % 2 === 0 ? "font-medium" : ""}`}
              style={{ gridColumn: 1, gridRow: slotIndex + 2 }}
            >
              {slotIndex % 2 === 0 ? time : ""}
            </div>
          ))}

          {weekDays.flatMap((dateKey, dayIndex) =>
            SLOTS.map((time, slotIndex) => {
              const slotStart = slotIso(dateKey, time);
              const slotFinish = slotIso(dateKey, slotEnd(time));
              const overlapping = bookings.filter(
                (booking) => booking.startAt < slotFinish && booking.endAt > slotStart,
              );
              const roomIsSelected = selectedRoom !== "all";
              const occupied = roomIsSelected ? overlapping.length > 0 : rooms.every(r => overlapping.some(b => b.roomId === r.id));

              return (
                <div
                  key={`${dateKey}-${time}`}
                  className="border-b border-r border-slate-100"
                  style={{ gridColumn: dayIndex + 2, gridRow: slotIndex + 2 }}
                >
                  {occupied ? (
                    <div className="h-full bg-rose-50 text-center text-xs text-rose-900">Занято</div>
                  ) : (
                    <Link
                      prefetch={false} href={bookingHref(selectedRoom, dateKey, time)}
                      aria-label={`Забронировать ${dateKey} в ${time}`}
                      className="flex h-full items-center justify-center text-xs text-slate-600 transition hover:bg-blue-50 hover:text-blue-700 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-blue-700"
                    >
                      {selectedRoom === "all" && overlapping.length > 0
                        ? `Занято: ${overlapping.length}`
                        : "+"}
                    </Link>
                  )}
                </div>
              );
            }),
          )}

          {selectedRoom !== "all" &&
            bookings.map((booking) => {
              const dayIndex = weekDays.indexOf(booking.startAt.slice(0, 10));
              if (dayIndex < 0) return null;
              const { rowStart, rowSpan } = isoToGridRows(booking.startAt, booking.endAt);

              return (
                <div
                  key={booking.id}
                  title={`${booking.title} · ${booking.startAt.slice(11, 16)}–${booking.endAt.slice(11, 16)}`}
                  className="z-10 m-1 overflow-hidden rounded-md border border-rose-200 bg-rose-100 p-1.5 text-xs text-rose-950 shadow-sm"
                  style={{
                    gridColumn: dayIndex + 2,
                    gridRow: `${rowStart + 1} / span ${rowSpan}`,
                  }}
                >
                  <span className="block truncate font-semibold">{booking.title}</span>
                  <span className="block truncate">
                    {booking.startAt.slice(11, 16)}–{booking.endAt.slice(11, 16)}
                  </span>
                </div>
              );
            })}
        </div>
      </div>

      <div className="block rounded-xl border border-slate-200 bg-white p-3 shadow-sm md:hidden">
        <div aria-label="Дни недели" className="grid grid-cols-7 gap-1">
          {weekDays.map((dateKey) => {
            const isSelected = dateKey === selectedDay;
            return (
              <button
                key={dateKey}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedDay(dateKey)}
                className={`min-h-[44px] rounded-lg border px-0 text-xs font-semibold capitalize focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                  isSelected
                    ? "border-blue-700 bg-blue-700 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-blue-50"
                }`}
              >
                {new Intl.DateTimeFormat("ru-RU", {
                  timeZone: MOSCOW_TIME_ZONE,
                  weekday: "short",
                  day: "numeric",
                }).format(new Date(`${dateKey}T12:00:00+03:00`))}
              </button>
            );
          })}
        </div>

        <h3 className="mb-2 mt-5 text-base font-semibold capitalize text-slate-900">
          {dayLabel(selectedDay, "long")}
        </h3>
        <div className="divide-y divide-slate-100">
          {SLOTS.map((time) => {
            const slotStart = slotIso(selectedDay, time);
            const slotFinish = slotIso(selectedDay, slotEnd(time));
            const overlapping = bookings.filter(
              (booking) => booking.startAt < slotFinish && booking.endAt > slotStart,
            );
            const occupied = selectedRoom !== "all" ? overlapping.length > 0 : rooms.every(r => overlapping.some(b => b.roomId === r.id));

            return (
              <div key={`${selectedDay}-${time}`} className="flex min-h-[52px] items-center gap-3 py-2">
                <span className="w-12 shrink-0 text-sm font-medium tabular-nums text-slate-600">
                  {time}
                </span>
                {occupied ? (
                  <div className="min-w-0 flex-1 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900">
                    <span className="font-semibold">Занято</span>
                    {overlapping[0] && <span className="ml-2 truncate">{overlapping[0].title}</span>}
                  </div>
                ) : (
                  <Link
                    prefetch={false} href={bookingHref(selectedRoom, selectedDay, time)}
                    className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                  >
                    <span>
                      {selectedRoom === "all" && overlapping.length > 0
                        ? `Есть занятость (${overlapping.length})`
                        : "Свободное время"}
                    </span>
                    <span aria-hidden="true" className="shrink-0 text-blue-700">Выбрать →</span>
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-sm border border-slate-200 bg-white" />
          Свободно
        </span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-sm bg-rose-100" />
          Занято
        </span>
      </div>
      </>}
    </section>
  );
}
