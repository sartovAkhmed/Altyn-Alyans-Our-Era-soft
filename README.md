# Altyn Alyans — платформа вахтовых лагерей

Цифровая платформа для вахтовых лагерей «Альянс Алтын» на месторождении Джеруй: расселение вахтовиков и гостей по правилам, запись на спорт с телефона, управление структурой лагерей.

**Статус:** в разработке.

## Документы

| Файл | Что внутри |
|---|---|
| [docs/SPEC.md](docs/SPEC.md) | Все функции продукта и согласованные решения |
| [docs/RULES.md](docs/RULES.md) | Бизнес-правила расселения, спорта и доступа с кодами |
| [docs/PLAN.md](docs/PLAN.md) | Стек, структура, модель данных, API, этапы, сценарий демо |
| [docs/DATA.md](docs/DATA.md) | Описание исходных данных и ловушки в них |
| [CLAUDE.md](CLAUDE.md) | Правила разработки для команды и ИИ-инструментов |
| [docs/case.pdf](docs/case.pdf) | Текст кейса с Приложениями 1 и 2 |
| [docs/brand/brandbook.pdf](docs/brand/brandbook.pdf) | Брендбук «Альянс Алтын» |
| [data/materials](data/materials) | Исходные данные: сотрудники, комнаты, койки, заселение, брони, спорт, списки на вахту |

## Коротко о продукте

- **Комендант** загружает Excel от отдела кадров → система предлагает расселение по правилам → комендант подтверждает. Кому не хватило места — в списке «Требует решения» с причиной.
- **Схема этажа как в кино**: койки, цвета статусов, перетаскивание с проверкой правил, календарь занятости.
- **Вахтовик** с телефона (PWA, работает без сети) видит свою койку и записывается на спорт в 2 нажатия.
- **Инструктор** отмечает посещение. Лимит мест защищён на уровне БД.
- **Админ** управляет лагерями, зданиями, комнатами, секциями, правилами, выгрузками.

## Стек

Django + DRF + PostgreSQL, React + Vite + TypeScript + PWA, Docker Compose. Подробно — в [docs/PLAN.md](docs/PLAN.md).

## Запуск

### Через Docker (рекомендуется для демо)

```bash
cp .env.example .env
docker compose up --build
# откройте http://localhost:8080 и войдите через демо-вход (DEMO_LOGIN=true)
```

Контейнеры: `db` (PostgreSQL 16), `backend` (gunicorn; при старте выполняет миграции и один раз загружает материалы кейса — `SEED_ON_START=false` отключает), `frontend` (nginx со статикой SPA, проксирует `/api`, `/admin`, `/static` на backend). Для PDF-выгрузок в образе backend есть шрифт DejaVu (кириллица).

### Локально без Docker

Нужны Python 3.12+, Node 20+ и PostgreSQL (по умолчанию `localhost:5433`, пользователь `postgres`, база `altyn`).

```bash
cp .env.example .env                      # при необходимости поправьте POSTGRES_*

# backend
cd backend
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt   # Linux/macOS: .venv/bin/pip
.venv/Scripts/python manage.py migrate
.venv/Scripts/python manage.py seed_materials                           # загрузка data/materials + демо-пользователи
.venv/Scripts/python manage.py demo_bed_states                          # демо: на этаже демо-вахтовика койки во всех состояниях (гость, бронь, ждёт подтверждения, сменщик, ремонт)
.venv/Scripts/python manage.py runserver                                # http://localhost:8000

# frontend (в другом терминале)
cd frontend
npm install
npm run dev                                                             # http://localhost:5173
```

Проверки перед коммитом: `ruff check` и `pytest` в `backend`, `npm run lint` и `npm test` в `frontend`. Для параллельной работы тесты можно гонять в отдельной БД: `TEST_DB_NAME=test_altyn_me pytest`.

Переменная `EXPORT_PDF_FONT` задаёт путь к TTF-шрифту с кириллицей для PDF-выгрузок (по умолчанию ищутся Arial / DejaVu / Liberation).
