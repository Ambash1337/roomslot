"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api } from "@/lib/api-client";
import type { Booking, EquipmentTag, Room } from "@/types/domain";

const equipmentLabels: Record<EquipmentTag, string> = {
  projector: "Проектор",
  whiteboard: "Доска",
  vcs: "Видеосвязь",
  computers: "Компьютеры",
  microphone: "Микрофон",
};

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("ru-RU", {
    dateStyle: "full",
    timeZone: "Europe/Moscow",
  }).format(new Date(iso));
}

export default function RoomPage() {
  const params = useParams<{ id: string }>();
  const roomId = Number(params.id);
  const [room, setRoom] = useState<Room | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!Number.isInteger(roomId) || roomId <= 0) {
      setError("Некорректный номер аудитории.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    api
      .getRoom(roomId)
      .then((result) => {
        if (!active) return;
        setRoom(result.room);
        setBookings(result.bookings);
      })
      .catch(() => {
        if (active) setError("Не удалось загрузить аудиторию. Возможно, она не найдена.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [roomId]);

  const upcomingBookings = bookings
    .filter((booking) => new Date(booking.startAt).getTime() >= Date.now())
    .slice(0, 7);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
      >
        ← К каталогу
      </Link>

      {loading ? (
        <p role="status" className="mt-5 rounded-2xl border border-slate-200 bg-white p-6 text-slate-600">
          Загружаем аудиторию…
        </p>
      ) : error ? (
        <p role="alert" className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
          {error}
        </p>
      ) : room ? (
        <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(18rem,0.8fr)]">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">
              Аудитория {room.code}
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">{room.name}</h1>
            <dl className="mt-6 grid grid-cols-2 gap-4">
              <div className="rounded-xl bg-slate-50 p-4">
                <dt className="text-sm text-slate-500">Корпус</dt>
                <dd className="mt-1 font-semibold text-slate-900">{room.building}</dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <dt className="text-sm text-slate-500">Этаж</dt>
                <dd className="mt-1 font-semibold text-slate-900">{room.floor}</dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <dt className="text-sm text-slate-500">Вместимость</dt>
                <dd className="mt-1 font-semibold text-slate-900">{room.capacity} мест</dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <dt className="text-sm text-slate-500">Статус</dt>
                <dd className="mt-1 font-semibold text-emerald-700">Доступна</dd>
              </div>
            </dl>

            <div className="mt-6">
              <h2 className="text-sm font-semibold text-slate-700">Оборудование</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {room.equipment.length > 0 ? (
                  room.equipment.map((tag) => (
                    <li key={tag} className="rounded-full bg-blue-50 px-3 py-1.5 text-sm font-medium text-blue-800">
                      {equipmentLabels[tag] ?? tag}
                    </li>
                  ))
                ) : (
                  <li className="text-sm text-slate-500">Дополнительное оборудование не указано</li>
                )}
              </ul>
            </div>

            <Link
              href={`/book?roomId=${room.id}`}
              className="mt-8 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-700 px-5 font-semibold text-white transition hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:w-auto"
            >
              Забронировать аудиторию
            </Link>
          </section>

          <section aria-labelledby="room-bookings-title" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <p className="text-sm font-medium text-blue-700">Ближайшее расписание</p>
            <h2 id="room-bookings-title" className="mt-1 text-xl font-bold text-slate-950">
              Брони аудитории
            </h2>
            {upcomingBookings.length > 0 ? (
              <ol className="mt-5 space-y-3">
                {upcomingBookings.map((booking) => (
                  <li key={booking.id} className="rounded-xl border border-slate-200 p-4">
                    <p className="font-semibold text-slate-900">{booking.title}</p>
                    <p className="mt-1 text-sm text-slate-600">{formatDate(booking.startAt)}</p>
                    <p className="mt-1 text-sm tabular-nums text-slate-600">
                      {booking.startAt.slice(11, 16)}–{booking.endAt.slice(11, 16)}
                    </p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                На ближайшее время броней нет.
              </p>
            )}
          </section>
        </div>
      ) : null}
    </main>
  );
}
