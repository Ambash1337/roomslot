# RoomSlot

**Показ с Windows по временной HTTPS-ссылке** — [установка и запуск Demo.cmd](docs/windows-server.md). Для локальной разработки см. инструкцию ниже.

Веб-сервис бронирования аудиторий и переговорных с серверной проверкой временных пересечений, экспортом в iCalendar (`.ics`) и разбором запросов на естественном языке (LLM).

Курсовая работа по дисциплине «Интернет-программирование», группа `15.27Д-ИВТ01/23б` (РЭУ им. Г.В. Плеханова).

## Документация и характеристики

- [Замеры качества и скорости Qwen 2.5 7B на Windows (GPU и CPU)](docs/eval-windows-7b.md)
- [Временная демонстрация с Windows через Nginx и Cloudflare Tunnel](docs/windows-server.md)

## Проверка режима CPU

В .env задайте `OLLAMA_MODEL=qwen2.5:7b` и `AI_PROVIDER=ollama`. После загрузки модели выполните `node --env-file=.env --import tsx scripts/show-ai.ts`, затем `ollama ps`. Проверьте столбец PROCESSOR — 100% CPU. Для контейнера используйте `docker compose exec ollama ollama ps` после первого запроса. Для приложения и прогрева задан параметр num_gpu=0.

Демонстрационный набор создаётся командой проекта в scripts/seed.ts. Отдельная открытая лицензия на данные не предоставлена. Для распространения набора согласуйте условия с авторами.

## Стек

- **Frontend / Fullstack:** Next.js (App Router), React, TypeScript, Tailwind CSS
- **API & Валидация:** Node.js 22+, Route Handlers, Zod
- **База данных:** SQLite 3 (WAL-режим) через `better-sqlite3`
- **ИИ-модуль:** Ollama (`qwen2.5:7b`) с Structured Outputs, плюс режимы `mock` и `cloud`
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

## Локальный запуск

Из корня этой версии проекта в PowerShell с Node 24, Git и запущенной Ollama выполните

```powershell
npm.cmd ci
npm.cmd run init:demo
ollama pull qwen2.5:7b
npm.cmd test
npm.cmd run build:demo
npm.cmd start
```

В macOS и Linux замените npm.cmd на npm. Откройте http://127.0.0.1:3000. При следующем запуске достаточно Ollama и npm start. Для разработки используйте npm run dev. Инициализация сохраняет существующую БД. На чистой установке создаются 8 аудиторий и 64 демоброни. Команда npm run seed отказывается заполнять непустую базу.

### Переключение режима ИИ (`.env`)

- `AI_PROVIDER=mock` — локальный парсер на регулярках без запуска нейросети (для тестов).
- `AI_PROVIDER=ollama` — по умолчанию, локальная модель через Ollama (`OLLAMA_URL`, `OLLAMA_MODEL=qwen2.5:7b`).
- `AI_PROVIDER=cloud` — любой OpenAI-совместимый API (`CLOUD_AI_URL`, `CLOUD_AI_API_KEY`, `CLOUD_AI_MODEL`).

## Запуск в Docker (VPS / production)

```bash
cp -n .env.example .env
# Укажите в .env:
# AI_PROVIDER=ollama
# OLLAMA_URL=http://ollama:11434
# DATABASE_PATH=/app/data/roomslot.db

docker compose up -d --build
docker exec -it roomslot-ollama ollama pull qwen2.5:7b
# Только при первом запуске на новом пустом томе!
docker compose run --rm --build seed
```

Конфигурация обратного прокси с HTTPS и лимитом частоты запросов к `/api/ai/parse` (`5r/m`, `burst=4`, HTTP `429`) лежит в `deploy/nginx.conf`.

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

### Временная ссылка для показа

На macOS с Node.js, npm и Ollama установите зависимости командой `brew install nginx cloudflared`. Запустите `bash scripts/share-demo.sh`. Для локальной проверки без публикации добавьте `--local`. Для доступа извне введите YES и скопируйте адрес https://…trycloudflare.com. Остановка — Ctrl+C. При новом запуске адрес меняется. Ссылка публичная, любой посетитель может просматривать и отменять брони. Используйте только вымышленные данные. Каждый запуск создаёт отдельную временную базу. Компьютер должен оставаться включённым и подключённым к интернету.
