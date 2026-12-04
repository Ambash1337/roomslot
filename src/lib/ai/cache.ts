import type { AiParseResult } from "@/types/domain";

export type CachedParsedIntent = AiParseResult["parsed"];

interface CacheEntry<T> {
    value: T;
    expiresAt: number;
}

const DEFAULT_MAX_ENTRIES = 200;
const DEFAULT_TTL_MS = 10 * 60 * 1000; // 10 минут

export function buildAiCacheKey(refDate: string, query: string): string {
    const normalized = query.trim().toLowerCase().replace(/\s+/g, " ");
    return `${refDate}:${normalized}`;
}

export class LruCache<T> {
    private readonly store = new Map<string, CacheEntry<T>>();

    constructor(
        private readonly maxEntries = DEFAULT_MAX_ENTRIES,
        private readonly ttlMs = DEFAULT_TTL_MS
    ) { }

    get(key: string): T | null {
        const entry = this.store.get(key);
        if (!entry) return null;

        if (Date.now() > entry.expiresAt) {
            this.store.delete(key);
            return null;
        }

        // Переносим запись в конец Map как недавно использованную (LRU)
        this.store.delete(key);
        this.store.set(key, entry);
        return entry.value;
    }

    set(key: string, value: T): void {
        if (this.store.has(key)) {
            this.store.delete(key);
        } else if (this.store.size >= this.maxEntries) {
            const oldestKey = this.store.keys().next().value;
            if (oldestKey !== undefined) {
                this.store.delete(oldestKey);
            }
        }

        this.store.set(key, {
            value,
            expiresAt: Date.now() + this.ttlMs,
        });
    }

    clear(): void {
        this.store.clear();
    }

    get size(): number {
        return this.store.size;
    }
}

export const aiParseCache = new LruCache<CachedParsedIntent>(
    DEFAULT_MAX_ENTRIES,
    DEFAULT_TTL_MS
);