"use client";

import { type FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, api } from "@/lib/api-client";

const examples = [
  "завтра после обеда на 4 человека с проектором",
  "в пятницу с 10 до 12 на 15 человек с доской",
  "сегодня в 18:00 на час переговорка на 6 мест",
];

type Status = "idle" | "loading" | "parsed" | "error";

export default function AiSearchBar() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [canFillManually, setCanFillManually] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await search(query);
  }

  async function search(value: string) {
    const normalizedQuery = value.trim();
    if (!normalizedQuery || status === "loading") return;

    setStatus("loading");
    setErrorMessage("");
    setCanFillManually(false);

    try {
      const result = await api.parseAi(normalizedQuery);
      const params = new URLSearchParams({
        date: result.parsed.date,
        start: result.parsed.startTime,
        end: result.parsed.endTime,
        source: "ai",
      });

      if (result.recommendedRoom) {
        params.set("roomId", String(result.recommendedRoom.id));
      }
      if (result.parsed.attendeesCount !== null) {
        params.set("attendees", String(result.parsed.attendeesCount));
      }

      params.set("equipment", result.parsed.equipment.join(","));
      result.parsed.assumptions.forEach(note => params.append("note", note));
      setStatus("parsed");
      router.push(`/book?${params.toString()}`);
    } catch (error) {
      setStatus("error");
      setCanFillManually(true);
      if (error instanceof ApiError && (error.status === 429 || error.status === 504)) {
        setErrorMessage(
          error.status === 429
            ? "Слишком много запросов. Попробуйте позже или заполните форму вручную."
            : "ИИ-поиск не ответил вовремя. Попробуйте ещё раз или заполните форму вручную.",
        );
        setCanFillManually(true);
        return;
      }

      setErrorMessage(
        error instanceof ApiError ? error.message : "Не удалось разобрать запрос. Попробуйте ещё раз.",
      );
    }
  }

  return (
    <section className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm sm:p-7">
      <div className="mb-4">
        <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">
          Поиск с помощью ИИ
        </p>
        <h2 className="mt-1 text-xl font-semibold text-slate-950 sm:text-2xl">
          Опишите встречу обычными словами
        </h2>
      </div>

      <form onSubmit={handleSubmit}>
        <label htmlFor="ai-room-query" className="sr-only">
          Запрос на бронирование аудитории
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            id="ai-room-query"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            maxLength={250}
            placeholder="Например: завтра после обеда на 4 человека с проектором"
            className="min-h-12 min-w-0 flex-1 rounded-xl border border-slate-300 px-4 text-base outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
          />
          <button
            type="submit"
            disabled={!query.trim() || status === "loading"}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 font-semibold text-white transition hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {status === "loading" && (
              <span
                aria-hidden="true"
                className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
              />
            )}
            {status === "loading" ? "Разбираем запрос..." : "Найти аудиторию"}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-sm text-slate-500">Попробуйте:</span>
          {examples.map((example) => (
            <button
              key={example}
              type="button"
              disabled={status === "loading"}
              onClick={() => { setQuery(example); void search(example); }}
              className="min-h-11 rounded-full border border-slate-200 bg-slate-50 px-3 text-left text-sm text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              {example}
            </button>
          ))}
        </div>
      </form>

      {status === "error" && (
        <div
          role="alert"
          className={`mt-4 flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
            canFillManually
              ? "border-amber-300 bg-amber-50 text-amber-950"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <p className="text-sm">{errorMessage}</p>
          {canFillManually && (
            <button
              type="button"
              onClick={() => router.push("/book")}
              className="min-h-11 shrink-0 rounded-lg border border-amber-400 bg-white px-4 text-sm font-semibold text-amber-950 transition hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"
            >
              Заполнить вручную
            </button>
          )}
        </div>
      )}

      <p aria-live="polite" className="sr-only">
        {status === "loading" ? "Разбираем запрос" : status === "parsed" ? "Запрос разобран" : ""}
      </p>
    </section>
  );
}
