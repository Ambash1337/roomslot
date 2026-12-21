# RoomSlot

Веб-сервис бронирования аудиторий и переговорных с серверной проверкой временных пересечений, экспортом в iCalendar (`.ics`) и разбором запросов на естественном языке (LLM).

Курсовая работа по дисциплине «Интернет-программирование», группа `15.27Д-ИВТ01/23б` (РЭУ им. Г.В. Плеханова).

## Стек

- **Frontend / Fullstack:** Next.js (App Router), React, TypeScript, Tailwind CSS
- **API & Валидация:** Node.js 20+, Route Handlers, Zod
- **База данных:** SQLite 3 (WAL-режим) через `better-sqlite3`
- **ИИ-модуль:** Ollama (`qwen2.5:1.5b`) с Structured Outputs, плюс режимы `mock` и `cloud`
- **Деплой:** Docker, Docker Compose, Nginx, Let's Encrypt (Certbot)

## Команда и распределение ролей

| Участник | Зона ответственности | Ветка |
| --- | --- | --- |
| Дудников Данила Романович | Бэкенд API (7 эндпоинтов), схема SQLite, транзакционная проверка конфликтов, сидер, экспорт `.ics` | `feat/backend-api-db` |
| Александрин Александр Иванович | Фронтенд (5 экранов), недельная сетка на CSS Grid, фильтры в URL, форма с ИИ-подстановкой и альтернативами `409` | `feat/frontend-ui` |
| Мазный Илья Сергеевич | ИИ-парсер (`ollama` / `cloud` / `mock`), детерминированный расчёт дат, LRU-кэш, оценка на 12 фразах, Docker и Nginx | `feat/ai-deploy` |

## Основные экраны и API

- **Экраны:** `/` (каталог и ИИ-ввод), `/calendar` (недельная сетка), `/rooms/[id]` (карточка аудитории), `/book` (форма бронирования), `/bookings` (список и отмена броней).
- **API:** `GET /api/rooms`, `GET /api/rooms/:id`, `GET /api/bookings`, `POST /api/bookings`, `PATCH /api/bookings/:id/cancel`, `GET /api/bookings/:id/ical`, `POST /api/ai/parse`.

## Локальный запуск (dev)

Требуется **Node.js 20 LTS** (или 22 LTS).

```bash
git clone [https://github.com/Ambash1337/roomslot.git](https://github.com/Ambash1337/roomslot.git)
cd roomslot
cp .env.example .env
npm install
npm run seed
npm run dev
```

После запуска приложение доступно на `http://localhost:3000`. Сидер создаёт 8 аудиторий и 64 бесконфликтные синтетические брони (72 записи).

### Переключение режима ИИ (`.env`)

- `AI_PROVIDER=mock` — локальный парсер на регулярках без запуска нейросети (по умолчанию).
- `AI_PROVIDER=ollama` — локальная модель через Ollama (`OLLAMA_URL`, `OLLAMA_MODEL=qwen2.5:1.5b`).
- `AI_PROVIDER=cloud` — любой OpenAI-совместимый API (`CLOUD_AI_URL`, `CLOUD_AI_API_KEY`, `CLOUD_AI_MODEL`).

## Запуск в Docker (VPS / production)

```bash
cp .env.example .env
# Укажите в .env:
# AI_PROVIDER=ollama
# OLLAMA_URL=http://ollama:11434
# DATABASE_PATH=/app/data/roomslot.db

docker compose up -d --build
docker exec -it roomslot-ollama ollama pull qwen2.5:1.5b
docker exec -it roomslot-app npx tsx scripts/seed.ts
```

Конфигурация обратного прокси с HTTPS и лимитом частоты запросов к `/api/ai/parse` (`5r/m`, `burst=3`, HTTP `429`) лежит в `deploy/nginx.conf`.

## Проверка и тестирование

- **Тест гонки (15 параллельных POST на один слот):** `npx tsx scripts/test-race.ts` (ожидается `1 × 201` и `14 × 409`).
- **Оценка ИИ-парсера на 12 фразах:** `npx tsx scripts/eval-ai.ts`.

### Сквозной сценарий проверки

1. На `/` ввести фразу «завтра после обеда на 4 человека с проектором» и убедиться в показе индикатора загрузки и переходе на `/book` с автозаполнением полей.
2. Подтвердить бронь (`201 Created`) и проверить, что она появилась на `/calendar`.
3. Повторно отправить бронь на ту же аудиторию и интервал — проверить ответ `409 Conflict` и список свободных альтернатив.
4. Скачать файл `.ics` и проверить импорт в календарь.
5. Отменить созданную бронь на `/bookings`.
6. (За Nginx) отправить 6 быстрых запросов к `POST /api/ai/parse` и убедиться, что срабатывает лимит `429`.