"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { EquipmentTag } from "@/types/domain";

const equipmentOptions: Array<{ value: EquipmentTag; label: string }> = [
  { value: "projector", label: "Проектор" },
  { value: "whiteboard", label: "Доска" },
  { value: "vcs", label: "Видеосвязь" },
  { value: "computers", label: "Компьютеры" },
  { value: "microphone", label: "Микрофон" },
];

export default function RoomFilters() {
  const [expanded, setExpanded] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function updateParam(key: string, value: string) {
    const params = new URLSearchParams(window.location.search);
    if (value) params.set(key, value);
    else params.delete(key);
    const query = params.toString();
    window.history.pushState(null, "", query ? pathname + "?" + query : pathname);
  }

  function toggleEquipment(tag: EquipmentTag, checked: boolean) {
    const params = new URLSearchParams(window.location.search);
    const selected = new Set(params.get("equipment")?.split(",").filter(Boolean));
    if (checked) selected.add(tag);
    else selected.delete(tag);

    const equipment = [...selected].sort().join(",");
    if (equipment) params.set("equipment", equipment);
    else params.delete("equipment");

    const query = params.toString();
    window.history.pushState(null, "", query ? pathname + "?" + query : pathname);
  }

  const selectedEquipment = new Set(
    searchParams.get("equipment")?.split(",").filter(Boolean) ?? [],
  );

  return (
    <section
      aria-labelledby="room-filters-title"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="room-filters-title" className="text-lg font-semibold text-slate-950">
          <span className="hidden md:inline">Фильтры аудиторий</span>
          <button type="button" className="min-h-11 md:hidden" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>Фильтры {expanded ? "−" : "+"}</button>
        </h2>
        <button
          type="button"
          onClick={() => router.replace(pathname, { scroll: false })}
          className="min-h-11 rounded-lg px-3 text-sm font-medium text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          Сбросить
        </button>
      </div>

      <div className={(expanded ? "grid" : "hidden") + " gap-5 md:grid md:grid-cols-2 lg:grid-cols-3"}>
        <label className="flex flex-col gap-2 text-sm font-medium text-slate-700">
          Корпус
          <select
            value={searchParams.get("building") ?? ""}
            onChange={(event) => updateParam("building", event.target.value)}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-base font-normal outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
          >
            <option value="">Все корпуса</option>
            <option value="1">Корпус 1</option>
            <option value="2">Корпус 2</option>
            <option value="3">Корпус 3</option>
          </select>
        </label>

        <label className="flex flex-col gap-2 text-sm font-medium text-slate-700">
          Минимальная вместимость
          <input
            type="number"
            min={1}
            max={200}
            inputMode="numeric"
            value={searchParams.get("minCapacity") ?? ""}
            onChange={(event) => updateParam("minCapacity", event.target.value)}
            placeholder="Любая"
            className="min-h-11 rounded-lg border border-slate-300 px-3 text-base font-normal outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
          />
        </label>

        <fieldset className="sm:col-span-2 lg:col-span-1">
          <legend className="mb-2 text-sm font-medium text-slate-700">Оборудование</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {equipmentOptions.map((option) => (
              <label key={option.value} className="inline-flex min-h-11 items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={selectedEquipment.has(option.value)}
                  onChange={(event) => toggleEquipment(option.value, event.target.checked)}
                  className="size-4 rounded border-slate-300 accent-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </section>
  );
}
