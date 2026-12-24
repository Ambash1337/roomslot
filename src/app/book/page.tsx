import BookingForm from "@/components/BookingForm";

type SearchParams = Record<string, string | string[] | undefined>;

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function BookPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <header>
        <p className="text-sm font-medium text-blue-700">RoomSlot</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">Новая бронь</h1>
        <p className="mt-3 text-base leading-7 text-slate-600">
          Заполните данные встречи и выберите свободную аудиторию.
        </p>
      </header>
      <BookingForm
        key={JSON.stringify(params)}
        notes={[params.note ?? []].flat()}
        equipment={firstValue(params.equipment)}
        initialRoomId={firstValue(params.roomId)}
        initialDate={firstValue(params.date)}
        initialStart={firstValue(params.start)}
        initialEnd={firstValue(params.end)}
        initialAttendees={firstValue(params.attendees)}
        source={firstValue(params.source)}
      />
    </main>
  );
}
