import { z } from "zod";

const isoMoscowRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:(00|30):00\+03:00$/;

export const CreateBookingSchema = z
  .object({
    roomId: z.number().int().positive(),
    title: z.string().trim().min(3, "Минимум 3 символа").max(120),
    organizerName: z.string().trim().min(2).max(80),
    organizerContact: z.string().trim().min(3).max(80),
    attendeesCount: z.number().int().min(1).max(200),
    startAt: z.string().regex(isoMoscowRegex, "Формат YYYY-MM-DDTHH:00|30:00+03:00"),
    endAt: z.string().regex(isoMoscowRegex, "Формат YYYY-MM-DDTHH:00|30:00+03:00"),
    source: z.enum(["manual", "ai"]).default("manual"),
  })
  .refine((v) => v.endAt > v.startAt, {
    message: "Время окончания должно быть позже начала",
    path: ["endAt"],
  })
  .refine((v) => {
    const sHour = Number(v.startAt.slice(11, 13));
    const eHour = Number(v.endAt.slice(11, 13));
    const eMin = Number(v.endAt.slice(14, 16));
    return v.startAt.slice(0, 10) === v.endAt.slice(0, 10) &&
      z.iso.date().safeParse(v.startAt.slice(0, 10)).success && sHour >= 8 && (eHour < 21 || (eHour === 21 && eMin === 0));
  }, {
    message: "Бронирование доступно с 08:00 до 21:00",
    path: ["startAt"],
  });
