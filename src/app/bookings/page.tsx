"use client";

import { useEffect, useState } from "react";
import { ApiError, api } from "@/lib/api-client";
import type { Booking } from "@/types/domain";

type StatusFilter = "all" | "confirmed" | "canceled";

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("ru-RU", {
    dateStyle: "medium",
    timeZone: "Europe/Moscow",
  }).format(new Date(iso));
}

export default function BookingsPage() {
  const [status, setStatus] = useState<StatusFilter>("confirmed");
  const [search, setSearch] = useState("");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [cancelingId, setCancelingId] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ status });


    api
      .getBookings(params, controller.signal)
      .then((result) => setBookings(result.bookings))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setErrorMessage(error instanceof Error ? error.message : "Не удалось загрузить брони.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [reloadKey, status]);

  const normalizedSearch = search.trim().toLocaleLowerCase("ru-RU");
  const visibleBookings = bookings.filter((booking) =>
    `${booking.title} ${booking.organizerName}`.toLocaleLowerCase("ru-RU").includes(normalizedSearch),
  );

  async function cancelBooking(booking: Booking) {
    if (!window.confirm(`Отменить бронь «${booking.title}»?`)) return;
    setCancelingId(booking.id);
    setErrorMessage("");

    try {
      await api.cancelBooking(booking.id);
      setLoading(true);
      setReloadKey((current) => current + 1);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : "Не удалось отменить бронь.",
      );
    } finally {
      setCancelingId(null);
    }
  }

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <header>
        <p className="text-sm font-medium text-blue-700">Управление встречами</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">Мои бронирования</h1>
        <p className="mt-3 text-base leading-7 text-slate-600">
          Общий список без авторизации. Найдите бронь, скачайте приглашение или отмените встречу.
        </p>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Статус
            <select
              value={status}
              onChange={(event) => { setLoading(true); setBookings([]); setErrorMessage(""); setStatus(event.target.value as StatusFilter); }}
              className="mt-2 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base font-normal text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            >
              <option value="confirmed">Подтверждённые</option>
              <option value="canceled">Отменённые</option>
              <option value="all">Все брони</option>
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Поиск по встрече или организатору
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Название или имя"
              className="mt-2 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-base font-normal text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </label>
        </div>
      </section>

      {errorMessage && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {errorMessage}
        </p>
      )}

      <section aria-label="Результаты поиска" aria-busy={loading}>
        {loading ? (
          <p role="status" className="rounded-xl border border-slate-200 bg-white p-6 text-slate-600">
            Загружаем бронирования…
          </p>
        ) : visibleBookings.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">
            Бронирований по выбранным условиям нет.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">Встреча</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Аудитория</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Дата и время</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Статус</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleBookings.map((booking) => (
                  <tr key={booking.id} className="align-top text-slate-700">
                    <td className="px-4 py-4">
                      <p className="font-semibold text-slate-950">{booking.title}</p>
                      <p className="mt-1 text-xs text-slate-500">{booking.organizerName}</p>
                    </td>
                    <td className="px-4 py-4">
                      <p className="font-medium text-slate-900">{booking.roomCode ?? `№ ${booking.roomId}`}</p>
                      {booking.roomName && <p className="mt-1 text-xs text-slate-500">{booking.roomName}</p>}
                    </td>
                    <td className="px-4 py-4 tabular-nums">
                      <p>{formatDate(booking.startAt)}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {booking.startAt.slice(11, 16)}–{booking.endAt.slice(11, 16)}
                      </p>
                    </td>
                    <td className="px-4 py-4">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                          booking.status === "confirmed"
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {booking.status === "confirmed" ? "Подтверждена" : "Отменена"}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex flex-wrap gap-2">
                        {booking.status === "confirmed" && <a
                          href={`/api/bookings/${booking.id}/ical`}
                          className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                        >
                          Скачать .ics
                        </a>}
                        {booking.status === "confirmed" && (
                          <button
                            type="button"
                            disabled={cancelingId === booking.id}
                            onClick={() => cancelBooking(booking)}
                            className="inline-flex min-h-11 items-center rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-800 hover:bg-rose-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 disabled:cursor-wait disabled:opacity-60"
                          >
                            {cancelingId === booking.id ? "Отменяем…" : "Отменить"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
