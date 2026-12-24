export const WORK_START_MIN = 8 * 60;
export const WORK_END_MIN = 21 * 60;
export const STEP_MIN = 30;

export const SLOTS = Array.from({ length: 26 }, (_, i) => {
  const minutes = WORK_START_MIN + i * STEP_MIN;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});

export function isoToGridRows(startAt: string, endAt: string) {
  const toMin = (iso: string) =>
    Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
  const start = Math.max(WORK_START_MIN, toMin(startAt));
  const end = Math.min(WORK_END_MIN, toMin(endAt));
  const rowStart = Math.floor((start - WORK_START_MIN) / STEP_MIN) + 1;
  const rowSpan = Math.max(1, Math.ceil((end - start) / STEP_MIN));

  return { rowStart, rowSpan };
}
