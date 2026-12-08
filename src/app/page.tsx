import { Suspense } from "react";
import AiSearchBar from "@/components/AiSearchBar";
import RoomCatalog from "@/components/RoomCatalog";
import RoomFilters from "@/components/RoomFilters";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <section className="max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">
          RoomSlot · аудитории университета
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
          Найдите место для следующей встречи
        </h1>
        <p className="mt-3 text-base leading-7 text-slate-600">
          Подберите аудиторию по вместимости и оборудованию или опишите встречу своими словами.
        </p>
      </section>

      <AiSearchBar />

      <Suspense
        fallback={
          <p role="status" className="rounded-xl border border-slate-200 bg-white p-6 text-slate-600">
            Загружаем каталог…
          </p>
        }
      >
        <RoomFilters />
        <RoomCatalog />
      </Suspense>
    </main>
  );
}
