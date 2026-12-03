export interface RawDateHint {
    exact_date?: string | null;
    date_offset_days?: number | null;
    target_weekday?: number | null; // 1=пн .. 7=вс
}

export function resolveBookingDate(hint: RawDateHint, refDateIso: string): string {
    if (hint.exact_date && /^\d{4}-\d{2}-\d{2}$/.test(hint.exact_date)) {
        return hint.exact_date;
    }

    const base = new Date(`${refDateIso}T12:00:00+03:00`);

    if (typeof hint.date_offset_days === "number" && hint.date_offset_days >= 0) {
        base.setUTCDate(base.getUTCDate() + hint.date_offset_days);
        return base.toISOString().slice(0, 10);
    }

    if (
        typeof hint.target_weekday === "number" &&
        hint.target_weekday >= 1 &&
        hint.target_weekday <= 7
    ) {
        const cur = base.getUTCDay() === 0 ? 7 : base.getUTCDay();
        let delta = hint.target_weekday - cur;
        if (delta <= 0) delta += 7;
        base.setUTCDate(base.getUTCDate() + delta);
        return base.toISOString().slice(0, 10);
    }

    return refDateIso;
}