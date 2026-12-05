# HoneyTrace

HoneyTrace — дипломный проект бакалавриата по разработке системы обнаружения и анализа атак на базе honeypot-сенсора Cowrie.

- **Официальная тема** — «Honeypot տեխնոլոգիայի հիման վրա հարձակումների հայտնաբերման և վերլուծության համակարգի մշակում».
- **Язык диплома** — армянский.
- **Защита** — апрель 2027 года.

Разработка системы составляет основную часть проекта. Исследование дополняет разработку. Все архитектурные решения требуют отдельного утверждения владельцем проекта.

## Локальный запуск

Нужны Node.js 22.12+ в ветке 22, npm и запущенный Docker Desktop с Docker Compose. Если используете nvm, выполните `nvm use` из корня репозитория **в каждом терминале**, включая новые вкладки VS Code. Проверьте версию командой `node -v`. Если zsh не находит команду `nvm` при стандартной установке, сначала выполните `source "$HOME/.nvm/nvm.sh"`.

Из корня репозитория выполните:

```sh
cp -n .env.example .env
docker compose up -d --wait postgres
npm --prefix backend ci
npm --prefix frontend ci
npm --prefix backend run db:migrate
```

При сборке и запуске backend в режиме разработки генерируется Prisma Client. Миграции создают таблицы событий, позиций чтения и инцидентов. Если меняете параметры PostgreSQL в `.env`, обновите `DATABASE_URL` соответствующим образом. Docker применяет начальные учётные данные при создании нового тома. Изменение `.env` не обновляет пользователя в существующей базе.

В первом терминале из корня репозитория запустите backend:

```sh
nvm use
npm --prefix backend run start:dev
```

Во втором терминале из корня репозитория запустите frontend:

```sh
nvm use
npm --prefix frontend run dev
```

Откройте [HoneyTrace](http://127.0.0.1:5173). Dashboard показывает состояние backend и PostgreSQL, статистику, события, инциденты и сессии. Backend, Vite и порт PostgreSQL доступны через loopback. Cowrie запускается отдельно и для работы приложения не требуется.

```sh
curl -i http://127.0.0.1:3000/api/health
```

При рабочем подключении API возвращает HTTP 200 и `{"status":"ok","backend":"up","database":"up"}`. Если backend работает, но PostgreSQL недоступен, API возвращает HTTP 503 с `database: "down"`.

Проверьте сборку обеих частей:

```sh
npm --prefix backend run build
npm --prefix frontend run build
```

Для запуска собранного приложения используйте `npm --prefix backend start` и `npm --prefix frontend run preview` вместо dev-команд. Предпросмотр доступен на порту 4173.

Для остановки приложения завершите оба процесса через Ctrl+C и выполните `docker compose stop postgres`. Данные сохранятся в томе PostgreSQL.

## Автоматический импорт событий

На macOS именованный том Cowrie доступен контейнерам Docker Desktop. Чтобы backend мог читать его, запустите тот же NestJS в Docker Compose вместо `npm --prefix backend run start:dev`. Если backend уже запущен на хосте, завершите его через Ctrl+C, чтобы освободить порт. Frontend продолжает работать через Vite на хосте.

```sh
cp -n .env.example .env
docker compose up -d --wait cowrie-ssh
docker compose up -d --build --wait backend
nvm use
npm --prefix frontend ci
npm --prefix frontend run dev
```

Контейнер backend применяет миграции при старте и монтирует том Cowrie только для чтения. Каждые пять секунд сборщик читает завершённые строки активного и сохранённых журналов после ротации. При штатной ротации Cowrie переименовывает старый файл и создаёт новый. Позиция сохраняется по inode и времени создания файла, а запись определяется по её байтовому смещению. События и новая позиция фиксируются одной транзакцией PostgreSQL. Сохраняйте файлы после ротации, пока сборщик их не прочитает.

Завершённые строки с некорректным JSON, без допустимой временной метки или без непустого `eventid` пропускаются. Строки длиннее 64 КиБ также пропускаются. Незавершённая строка ждёт перевода строки. Корректная запись с неизвестным `eventid` сохраняется как `cowrie.unknown` с разрешёнными полями и доступна в журнале событий. Формат полей Cowrie описан в [официальном справочнике](https://docs.cowrie.org/en/stable/OUTPUT.html).

- `GET /api/events?page=1&limit=25` возвращает `items`, `page`, `limit` и `hasNext`. Новейшие по времени события идут первыми.
- `GET /api/events/:id` возвращает событие по UUID. Используйте `id` из списка.
- `npm --prefix backend test` запускает тесты нормализации и чтения файлов.
- `npm --prefix backend run test:integration` проверяет сборщик в отдельной временной схеме локального PostgreSQL.

Для остановки импорта выполните `docker compose --profile events stop backend`.

## Обнаружение инцидентов

Таблица «Инциденты» обновляется автоматически. DetectionModule анализирует сохранённые события Cowrie по времени их возникновения. Пороговые значения служат предварительными эвристиками.

| Правило | Условие | Уровень |
| --- | --- | --- |
| R001 | Не менее пяти неудачных SSH-входов в скользящем окне 60 секунд. Группировка по сенсору, IP и протоколу. Перекрывающиеся окна образуют один инцидент. | Medium |
| R002 | Успешный вход после не менее трёх отказов за пять минут в той же группе сенсора, IP, протокола и сессии. Отказы до предыдущего успешного входа повторно не учитываются. | High |
| R003 | Ввод команды позже успешного входа в той же сессии того же сенсора. В одном инциденте учитываются успешный вход и последующие события ввода. | Medium |

Успешный вход относится к эмуляции Cowrie. IP служит для корреляции событий и сам по себе не идентифицирует человека. Правила используют тип и метаданные события. Содержимое команды отбрасывается при импорте.

- `GET /api/incidents?page=1&limit=25` возвращает `items`, `page`, `limit` и `hasNext`. Список отсортирован по времени последнего связанного события.
- `GET /api/incidents/:id` возвращает инцидент и связанные нормализованные события.

Чтобы пересчитать инциденты по уже сохранённым событиям, запустите команды с хоста при работающем PostgreSQL:

```sh
npm --prefix backend run build
npm --prefix backend run detection:replay
```

Повторный анализ неизменившихся данных сохраняет идентификаторы инцидентов. Если позднее событие меняет начало серии R001, пересчёт может заменить инцидент записью с новым UUID. Запрос прежнего UUID тогда вернёт HTTP 404. Актуальный инцидент можно найти в списке.

## Dashboard

Раздел Overview показывает общие счётчики PostgreSQL и активность по часовым или дневным интервалам UTC. Events поддерживает фильтрацию по времени, точному IP и типу. Incidents показывает причину срабатывания и связанные события. Sessions группирует записи по паре `sensorId` и `sessionId`. Интерфейс автоматически запрашивает обновления каждые пять секунд.

- `GET /api/dashboard?range=24h` возвращает сводку, распределение и последние инциденты. Поддерживаются `24h` и `7d`.
- `GET /api/events` принимает `from` и `to` в формате ISO UTC, `ip` и `type`. `GET /api/events/types` возвращает доступные типы.
- `GET /api/incidents` принимает `severity` и `rule`.
- `GET /api/sessions` и `GET /api/sessions/:sensorId/:sessionId` возвращают постраничный список и хронологию событий сессии.

## Локальная лаборатория Cowrie

На Apple Silicon используется официальный образ Cowrie 3.1.10 с вариантом `linux/arm64`. Сенсор работает в режиме эмуляции SSH в отдельной внутренней сети без внешнего маршрута. TCP-прокси HAProxy публикует только `127.0.0.1:2222` и направляет подключения к Cowrie. Telnet и SSH-перенаправление отключены. Docker Engine должен быть версии 28 или новее. См. [установку Cowrie через Docker](https://docs.cowrie.org/en/stable/docker/README.html) и [документацию о публикации портов Docker](https://docs.docker.com/engine/network/port-publishing/).

Из корня репозитория запустите сенсор и локальный вход:

```sh
cp -n .env.example .env
docker compose up -d --wait cowrie-ssh
docker compose --profile cowrie ps cowrie cowrie-ssh
docker compose port cowrie-ssh 2222
```

Для появления тестового события выполните одну попытку входа с вымышленным паролем. При входе Cowrie запишет `cowrie.login.success`, при отказе — `cowrie.login.failed`. Если появится приглашение эмулированной оболочки, завершите сеанс через Ctrl+D. Поле `src_ip` в этой схеме содержит адрес TCP-прокси внутри лаборатории.

```sh
ssh -F /dev/null -p 2222 -o PreferredAuthentications=password \
  -o NumberOfPasswordPrompts=1 -o StrictHostKeyChecking=no \
  -o UserKnownHostsFile=/dev/null -o GlobalKnownHostsFile=/dev/null \
  ht011-synthetic@127.0.0.1
```

Cowrie пишет по одному JSON-объекту на строку в `cowrie.json` в именованном томе `cowrie-logs`. Следующая команда проверяет чтение без доступа к сети и выводит только типы последних событий:

```sh
sensor_id=$(docker compose ps -aq cowrie)
sensor_image=$(docker inspect --format '{{.Image}}' "$sensor_id")
log_volume=$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/cowrie/cowrie-git/var/log/cowrie"}}{{.Name}}{{end}}{{end}}' "$sensor_id")
docker run --rm --network none \
  --mount "type=volume,source=$log_volume,target=/logs,readonly" \
  "$sensor_image" -c 'import json; from collections import deque; print(*(json.loads(line)["eventid"] for line in deque(open("/logs/cowrie.json"), maxlen=5)), sep="\n")'
```

Остановите только лабораторию, сохранив журнал и состояние PostgreSQL:

```sh
docker compose --profile cowrie stop cowrie-ssh cowrie
```

В журнале могут быть IP-адреса и введённые пароли. Храните его в локальном томе. Git можно использовать для обезличенных примеров.

## Документация

| Документ | Назначение |
| --- | --- |
| [Концепция](docs/CONCEPT.md) | Исходные требования и открытые вопросы |
| [PRD](docs/PRD.md) | Требования к системе и критерии приёмки |
| [Архитектура](docs/ARCHITECTURE.md) | Архитектурное описание после утверждения решений |
| [Безопасность](docs/SECURITY.md) | Требования к безопасности и обращению с данными |
| [Дорожная карта](docs/ROADMAP.md) | Этапы проекта и контрольные точки |
| [Задачи](docs/TASKS.md) | Реестр задач |
| [Решения](docs/DECISIONS.md) | Реестр решений и подтверждений владельца |
| [Исследование](docs/RESEARCH.md) | Вопросы, методика и результаты исследования |
| [Итоговая проверка MVP](docs/VALIDATION.md) | Результаты, замеры и сценарий офлайн-демонстрации |

## Структура репозитория

| Каталог | Назначение |
| --- | --- |
| `backend/` | Серверная часть |
| `frontend/` | Пользовательский интерфейс |
| `sensors/` | Материалы по основному сенсору Cowrie |
| `infrastructure/` | Материалы по инфраструктуре |
| `experiments/` | Материалы экспериментов |
| `thesis/` | Материалы диплома на армянском языке |
| `tests/` | Материалы тестирования |

Правила работы ИИ-агентов описаны в [AGENTS.md](AGENTS.md).
