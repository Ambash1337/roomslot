"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api-client";
import type { EquipmentTag, Room } from "@/types/domain";

const equipmentLabels: Record<EquipmentTag, string> = {
  projector: "Проектор",
  whiteboard: "Доска",
  vcs: "Видеосвязь",
  computers: "Компьютеры",
  microphone: "Микрофон",
};

export default function RoomCatalog() {
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  return <Results key={query} query={query} />;
}

function Results({ query }: { query: string }) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;


    api
      .getRooms(query)
      .then((result) => {
        if (active) setRooms(result.rooms);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [query]);

  return (
    <section aria-labelledby="room-catalog-title">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-blue-700">Пространство для вашей встречи</p>
          <h2 id="room-catalog-title" className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
            Доступные аудитории
          </h2>
        </div>
        {!loading && !error && (
          <p className="text-sm text-slate-500">Найдено: {rooms.length}</p>
        )}
      </div>

      {loading ? (
        <p role="status" className="rounded-xl border border-slate-200 bg-white p-6 text-slate-600">
          Загружаем аудитории…
        </p>
      ) : error ? (
        <div role="status" className="rounded-xl border border-slate-200 bg-white p-6 text-slate-600">
          Каталог пока недоступен. Попробуйте обновить страницу позже.
        </div>
      ) : rooms.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="font-medium text-slate-800">По этим условиям аудиторий не найдено</p>
          <p className="mt-1 text-sm text-slate-500"><Link href="/" className="text-blue-700 underline">Сбросить фильтры</Link></p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {rooms.map((room) => (
            <article
              key={room.id}
              className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-blue-700">Аудитория {room.code}</p>
                  <h3 className="mt-1 text-lg font-semibold text-slate-950">{room.name}</h3>
                </div>
                <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">
                  {room.capacity} мест
                </span>
              </div>

              <p className="mt-3 text-sm text-slate-600">
                Корпус {room.building} · этаж {room.floor}
              </p>

              <ul aria-label="Оборудование" className="mt-4 flex flex-wrap gap-2">
                {room.equipment.map((tag) => (
                  <li key={tag} className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-800">
                    {equipmentLabels[tag] ?? tag}
                  </li>
                ))}
              </ul>

              <div className="mt-auto flex flex-wrap gap-3 pt-6">
                <Link
                  href={`/rooms/${room.id}`}
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  Подробнее
                </Link>
                <Link
                  href={`/book?roomId=${room.id}`}
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  Забронировать
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
