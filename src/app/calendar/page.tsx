import WeekGrid from "@/components/WeekGrid";

import { connection } from "next/server";

export default async function CalendarPage() {
  await connection();
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <header className="max-w-3xl">
        <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
          Календарь аудиторий
        </h1>
        <p className="mt-3 text-base leading-7 text-slate-600">
          Выберите неделю и аудиторию, чтобы посмотреть занятость и перейти к бронированию.
        </p>
      </header>
      <WeekGrid />
    </main>
  );
}
