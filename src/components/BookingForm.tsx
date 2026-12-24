"use client";

import { type FormEvent, useEffect, useState } from "react";
import { ApiError, api } from "@/lib/api-client";
import type { Room } from "@/types/domain";

interface BookingFormProps {
  initialRoomId?: string;
  initialDate?: string;
  initialStart?: string;
  initialEnd?: string;
  initialAttendees?: string;
  source?: string;
  notes: string[];
  equipment?: string;
}

function endTimeAfterOneHour(start: string) {
  const [hour, minute] = start.split(":").map(Number);
  const totalMinutes = Math.min(hour * 60 + minute + 60, 21 * 60);
  return `${String(Math.floor(totalMinutes / 60)).padStart(2, "0")}:${String(totalMinutes % 60).padStart(2, "0")}`;
}

function getAlternatives(extra: unknown): Room[] {
  if (typeof extra !== "object" || extra === null || !("alternatives" in extra)) return [];
  return Array.isArray(extra.alternatives) ? (extra.alternatives as Room[]) : [];
}

function toMoscowIso(date: string, time: string) {
  return `${date}T${time}:00+03:00`;
}

function AiBadge() {
  return (
    <span className="ml-2 inline-flex rounded-full bg-blue-50 px-2 py-0.5 align-middle text-[11px] font-semibold text-blue-800">
      Заполнено по запросу
    </span>
  );
}

export default function BookingForm({
  initialRoomId = "",
  initialDate = "",
  initialStart = "10:00",
  initialEnd,
  initialAttendees,
  notes, equipment,
  source = "manual",
}: BookingFormProps) {
  const aiFilled = source === "ai";
  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsError, setRoomsError] = useState(false);
  const [roomId, setRoomId] = useState(initialRoomId);
  const [date, setDate] = useState(initialDate);
  const [start, setStart] = useState(initialStart);
  const [end, setEnd] = useState(initialEnd || endTimeAfterOneHour(initialStart));
  const [attendees, setAttendees] = useState(initialAttendees ?? "1");
  const [title, setTitle] = useState("");
  const [organizerName, setOrganizerName] = useState("");
  const [organizerContact, setOrganizerContact] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [alternatives, setAlternatives] = useState<Room[]>([]);
  const [createdId, setCreatedId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getRooms()
      .then((result) => {
        if (active) setRooms(result.rooms);
      })
      .catch(() => {
        if (active) setRoomsError(true);
      })
      .finally(() => {
        if (active) setRoomsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setAlternatives([]);
    if (isSubmitting) return;
    if (end <= start) return setErrorMessage("Окончание должно быть позже начала.");
    setIsSubmitting(true);

    try {
      const result = await api.createBooking({
        roomId: Number(roomId),
        title: title.trim(),
        organizerName: organizerName.trim(),
        organizerContact: organizerContact.trim(),
        attendeesCount: Number(attendees),
        startAt: toMoscowIso(date, start),
        endAt: toMoscowIso(date, end),
        source: aiFilled ? "ai" : "manual",
      });
      setCreatedId(result.id);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setErrorMessage(error.message);
        setAlternatives(getAlternatives(error.extra));
      } else {
        setErrorMessage(error instanceof Error ? error.message : "Не удалось создать бронь.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const selected = rooms.find(room => String(room.id) === roomId);
  const missing = equipment?.split(",").filter(tag => !selected?.equipment.some(item => item === tag));

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      {createdId !== null && (
        <div role="status" className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950">
          <p className="font-semibold">Бронь №{createdId} создана.</p>
          <a
            href={`/api/bookings/${createdId}/ical`}
            className="mt-2 inline-flex min-h-10 items-center rounded-lg px-2 text-sm font-semibold text-emerald-900 underline underline-offset-2 hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
          >
            Скачать .ics
          </a>
          <a className="ml-4 underline" href="/bookings">Мои брони</a>
        </div>
      )}

      {errorMessage && (
        <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {errorMessage}
        </div>
      )}

      {roomsError && (
        <p role="status" className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          Не удалось загрузить список аудиторий. Обновите страницу и попробуйте снова.
        </p>
      )}

      {createdId === null && <form onSubmit={handleSubmit} className="space-y-5" onChange={() => { setAlternatives([]); setErrorMessage(""); }}>
        <p>Время московское · 08:00–21:00 · шаг 30 минут</p>
        {aiFilled && !initialRoomId && <p>Подходящая аудитория не найдена. Проверьте условия.</p>}
        {equipment && <p>Оборудование по запросу: {equipment} <AiBadge /></p>}
        {notes.map((note,i) => <p key={i} className="text-sm text-blue-800">{note}</p>)}
        <label className="block text-sm font-medium text-slate-700">
          Аудитория{aiFilled && initialRoomId && <AiBadge />}
          <select
            required
            value={roomId}
            onChange={(event) => {
              setRoomId(event.target.value);
              setAlternatives([]);
              setErrorMessage("");
            }}
            disabled={roomsLoading || roomsError}
            className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-normal text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
          >
            <option value="">{roomsLoading ? "Загружаем аудитории…" : "Выберите аудиторию"}</option>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.code} · {room.name} · до {room.capacity} мест
              </option>
            ))}
          </select>
        </label>

        {selected && !!missing?.length && <p role="status" className="text-amber-900">В аудитории нет: {missing.join(", ")}. Проверьте выбор.</p>}
        {alternatives.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
            <h2 className="text-sm font-semibold text-amber-950">Свободные альтернативы</h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {alternatives.map((room) => (
                <li key={room.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setRoomId(String(room.id));
                      setAlternatives([]);
                      setErrorMessage("");
                    }}
                    className="min-h-12 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-left text-sm text-amber-950 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"
                  >
                    <span className="font-semibold">{room.code} · {room.name}</span>
                    <span className="ml-1 text-amber-800">({room.capacity} мест)</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <label className="block text-sm font-medium text-slate-700">
          Название встречи
          <input
            required
            minLength={3}
            maxLength={120}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base font-normal text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
          />
        </label>

        <div className="grid gap-5 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Организатор
            <input
              required
              minLength={2}
              maxLength={80}
              value={organizerName}
              onChange={(event) => setOrganizerName(event.target.value)}
              className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base font-normal text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Контакт организатора
            <input
              required
              minLength={3}
              maxLength={80}
              value={organizerContact}
              onChange={(event) => setOrganizerContact(event.target.value)}
              placeholder="Телефон, почта или мессенджер"
              className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base font-normal text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </label>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Дата{aiFilled && <AiBadge />}
            <input
              required
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base font-normal text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Участники{aiFilled && initialAttendees && <AiBadge />}
            <input
              required
              type="number"
              min={1}
              max={200}
              value={attendees}
              onChange={(event) => setAttendees(event.target.value)}
              className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base font-normal text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </label>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Начало{aiFilled && <AiBadge />}
            <input
              required
              type="time"
              min="08:00" max="21:00" step={1800}
              value={start}
              onChange={(event) => setStart(event.target.value)}
              className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base font-normal text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Окончание{aiFilled && <AiBadge />}
            <input
              required
              type="time"
              min="08:00" max="21:00" step={1800}
              value={end}
              onChange={(event) => setEnd(event.target.value)}
              className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base font-normal text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={isSubmitting || roomsLoading || roomsError || !selected}
          className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-700 px-5 font-semibold text-white transition hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 sm:w-auto"
        >
          {isSubmitting ? "Создаём бронь…" : "Забронировать"}
        </button>
      </form>}
    </section>
  );
}
