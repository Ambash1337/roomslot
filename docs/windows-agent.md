# RoomSlot на Windows · задание для ИИ-агента

Передайте агенту этот файл целиком вместе с репозиторием или архивом roomslot-demo.bundle.

> Разверни RoomSlot на этом ПК под Windows 10/11 x64. Работай в PowerShell в профиле текущего пользователя. Сам выполни команды, проверь сайт в браузере, оставь его запущенным и сообщи адрес, папку, ветку, SHA, модель и результаты. Не перезаписывай существующие проекты, базы и .env. Не публикуй сайт в интернете. При ошибке останови текущий шаг, выясни причину, исправь и повтори. Не выдавай mock за рабочую модель.

## 1. Проверь окружение

```powershell
Get-Command git,node,npm.cmd,ollama -ErrorAction SilentlyContinue
git --version
node -v
npm.cmd -v
ollama --version
Get-NetTCPConnection -LocalPort 3000,11434 -State Listen -ErrorAction SilentlyContinue
```

Если компонента нет, установи недостающий из официального источника с разрешения владельца ПК. Нужны [Git for Windows](https://git-scm.com/download/win), [Node.js](https://nodejs.org/en/download) 24 LTS x64 с npm и [Ollama для Windows](https://docs.ollama.com/windows). После установки открой новый PowerShell. Команда npm.cmd работает без изменения ExecutionPolicy. Учитывай 4,7 ГБ на веса 7B плюс место для зависимостей и сборки. На слабом ПК см. раздел 6. Docker, Python и облачный ключ для обычной установки не нужны.

## 2. Получи код одним способом

Если проект уже открыт в рабочей папке, проверь `git status -sb` и наличие `scripts/init-demo.mjs`. Если они на месте, пропусти клонирование. При конфликте имён выбери новую папку. Все команды после клонирования выполняй в корне с package.json.

**Из переданного Git-архива**. Помести файл в Downloads. Этот способ работает до публикации ветки.

```powershell
Set-Location $HOME
git clone --branch feat/roomslot-demo "$HOME\Downloads\roomslot-demo.bundle" roomslot-demo
Set-Location roomslot-demo
```

**Из GitHub после публикации ветки**. Сначала проверь, что ветка существует. Если вывода нет, используй архив. После слияния в main можно клонировать main и проверить наличие новых скриптов.

```powershell
Set-Location $HOME
git ls-remote --heads https://github.com/Ambash1337/roomslot.git feat/roomslot-demo
git clone --branch feat/roomslot-demo https://github.com/Ambash1337/roomslot.git roomslot-demo
Set-Location roomslot-demo
```

```powershell
git status -sb
git log -1 --oneline
Get-Content package.json
```

В PowerShell 5.1 запускай команды последовательно и проверяй `$LASTEXITCODE` сразу после каждой внешней команды. Ненулевой код требует проверки. Не используй цепочки с &&.

## 3. Установи зависимости и создай демобазу

```powershell
npm.cmd ci
npm.cmd run init:demo
git check-ignore .env data/roomslot.db
```

[init-demo.mjs](../scripts/init-demo.mjs) копирует [.env.example](../.env.example) только при отсутствии .env. При первом запуске создаёт SQLite с 8 аудиториями и 64 бронями. Повторный запуск сохраняет БД. Нестандартный DATABASE_PATH требует отдельной проверки. **Не запускай npm run seed на существующей базе** — команда очищает все таблицы. Для новой установки ожидаются такие параметры, секреты оставь пустыми.

```dotenv
DATABASE_PATH=./data/roomslot.db
AI_PROVIDER=ollama
OLLAMA_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen2.5:7b
```

Проверь отсутствие конфликтующих переменных текущего процесса и .env.local. Не выводи ключи в отчёт. Для нативной SQLite используй Node x64 и зависимости, установленные именно на Windows. При ошибке компиляции better-sqlite3 сначала проверь версию Node, доступ к готовым бинарным сборкам и npm ci. Для сборки из исходников нужны Python и Visual Studio Build Tools с C++.

## 4. Подключи настоящую модель

```powershell
Invoke-RestMethod http://127.0.0.1:11434/api/tags
ollama list
ollama pull qwen2.5:7b
node --env-file=.env --import tsx scripts/show-ai.ts
```

Ollama обычно уже работает в фоне. Если первый запрос не прошёл, сначала запусти приложение Ollama из меню «Пуск». Альтернатива — `ollama serve` в отдельном терминале. Когда порт уже слушает Ollama, второй процесс не нужен. При наличии модели в списке загрузку можно пропустить. Убедись, что response.message.content содержит JSON. Прогрев может потребовать второй попытки после загрузки весов. Скрипт show-ai обращается к стандартному локальному порту напрямую.

## 5. Собери, запусти и проверь

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build:demo
npm.cmd start
```

Ожидается 16 тестов без падений. [Запуск](../scripts/start-local.mjs) копирует стили и public, задаёт абсолютный путь к БД и запускает Next на 127.0.0.1. Оставь этот терминал открытым. Во втором PowerShell из корня проекта выполни

```powershell
Set-Location "$HOME\roomslot-demo"
$base = 'http://127.0.0.1:3000'
(Invoke-RestMethod "$base/api/rooms").rooms.Count
$body = @{ query = 'завтра в 8 вечера' } | ConvertTo-Json
$result = Invoke-RestMethod -Method Post -Uri "$base/api/ai/parse" -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body))
$result | ConvertTo-Json -Depth 6
Start-Process $base
node --env-file=.env --import tsx scripts/check-time.ts
node --import tsx scripts/eval-ai.ts
```

На новой базе ожидается 8 комнат. Первый разбор должен вернуть provider=ollama, завтра по Москве, 20:00–21:00. Повтор может вернуть cache. Оценка 12 фраз сравнивает 48 полей, проверь итоговые числа и расхождения, даже если процесс завершился с кодом 0. В браузере проверь шапку, стили карточек и фильтры, затем пройди [сценарий показа](demo.md). Для проверки альтернатив и отмены используй только свои тестовые записи на демобазе. При отсутствии браузерного доступа сообщи об этом.

## 6. Восстановление и повторный запуск

- При занятом 3000 проверь существующий сайт. Для другого проекта оставь процесс в покое. Задай `$env:PORT='3100'` перед npm.cmd start, во втором окне измени $base и задай `$env:EVAL_API_URL="$base/api/ai/parse"`. Скрипт test-race привязан к 3000 и изменяет историю, не запускай его на чужом сервере.
- При 503 проверь ollama list, адрес и имя модели. При 504 прогрей модель. Если 7B стабильно не укладывается в 12 секунд, выполни `ollama pull qwen2.5:1.5b`, замени только OLLAMA_MODEL в .env и перезапусти Next. Повтори проверки и сообщи о снижении точности.
- При ошибке прав на символьные ссылки в standalone проверь режим разработчика Windows с владельцем ПК. Временно можно запустить `npm.cmd run dev -- --hostname 127.0.0.1`. Отметь, что production-сборка не подтверждена.
- При странице без стилей останови свой Next, повтори build:demo и start, обнови Ctrl+F5. Проверь CSS в Network.
- Для остановки используй Ctrl+C в терминале приложения. На следующий день запусти Ollama, открой папку и выполни `npm.cmd start`. После изменения кода повтори сборку. При обновлении зависимостей сначала выполни npm.cmd ci. Не переноси node_modules и .next между компьютерами.
- Передай владельцу адрес, путь, SHA, версию Node, имя модели, длительность ответа и статус каждой проверки. Перечисли оставшиеся ошибки отдельно. Локальная демоверсия имеет общий список броней без авторизации.
