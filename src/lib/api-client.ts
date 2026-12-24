import type { AiParseResult, Booking, BookingPayload, Room } from "@/types/domain";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public extra?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(url, { ...init, headers });
  const data: unknown = await res.json().catch(() => {
    if (init?.signal?.aborted) throw init.signal.reason;
    if (res.ok) throw new ApiError(502, "BAD_JSON", "Сервер вернул неверный формат данных");
    return {};
  });

  if (!res.ok) {
    const error =
      typeof data === "object" && data !== null && "error" in data
        ? data.error
        : undefined;
    const details =
      typeof error === "object" && error !== null
        ? error
        : undefined;
    const code =
      details && "code" in details && typeof details.code === "string"
        ? details.code
        : "ERR";
    const message =
      details && "message" in details && typeof details.message === "string"
        ? details.message
        : "Ошибка запроса";

    throw new ApiError(res.status, code, message, data);
  }

  return data as T;
}

export const api = {
  getRooms: (qs = "") =>
    req<{ rooms: Room[] }>(`/api/rooms${qs ? `?${qs}` : ""}`),
  getRoom: (id: number) =>
    req<{ room: Room; bookings: Booking[] }>(`/api/rooms/${id}`),
  getBookings: (params: URLSearchParams, signal?: AbortSignal) =>
    req<{ bookings: Booking[] }>(`/api/bookings?${params.toString()}`, { signal }),
  createBooking: (payload: BookingPayload) =>
    req<{ id: number }>("/api/bookings", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  cancelBooking: (id: number) =>
    req<{ ok: boolean }>(`/api/bookings/${id}/cancel`, { method: "PATCH" }),
  parseAi: (query: string) =>
    req<AiParseResult>("/api/ai/parse", {
      method: "POST",
      body: JSON.stringify({ query }),
    }),
};
