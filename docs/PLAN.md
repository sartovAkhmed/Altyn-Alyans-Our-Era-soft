# План реализации

Что строим и в каком порядке. Требования — `docs/SPEC.md`, бизнес-правила — `docs/RULES.md`.

---

## 1. Стек

| Слой | Технология |
|---|---|
| Backend | Python 3.12, Django 5, Django REST Framework, django-filter |
| БД | PostgreSQL 16 (расширение `btree_gist` для ограничений по датам) |
| Excel | openpyxl (чтение и xlsx-выгрузка), WeasyPrint или ReportLab (pdf) |
| Вход | Google OAuth 2.0 (django-allauth или social-auth), JWT/сессия для SPA |
| Email | Внешний сервис через django-anymail (Mailgun/SendGrid) |
| Frontend | React 18, Vite, TypeScript, React Router, TanStack Query |
| UI | Свои компоненты по брендбуку, шрифт Onest, dnd-kit для перетаскивания, Recharts для графиков |
| i18n | react-i18next (RU/EN/KG), Django `gettext` для писем и ошибок |
| PWA | vite-plugin-pwa (Workbox), IndexedDB для офлайн-данных |
| Инфраструктура | Docker Compose: `db`, `backend` (gunicorn), `frontend` (nginx со статикой и прокси на API) |
| Тесты | pytest + pytest-django, Vitest, Playwright для e2e |

Фоновые задачи (email, генерация занятий на 4 недели) — сначала синхронно и по cron-команде `manage.py`. Celery + Redis добавить, когда появится нагрузка.

## 2. Структура репозитория

```
.
├── backend/
│   ├── config/              # settings, urls, wsgi
│   ├── apps/
│   │   ├── accounts/        # users, roles, Google login, guest codes, demo login
│   │   ├── camps/           # Camp, Building, Floor, Room, Bed, floor plan positions
│   │   ├── staff/           # Employee, shift partners, deactivation
│   │   ├── housing/         # Stay, GuestBooking, allocation engine, rules config
│   │   ├── imports/         # Excel parsing, validation, diff, ImportBatch
│   │   ├── sports/          # SportObject, ActivityType, Section, Session, Booking, Interest
│   │   ├── notifications/   # in-app + email
│   │   ├── audit/           # AuditLog
│   │   ├── exports/         # export builder, templates, xlsx/csv/pdf
│   │   └── dashboard/       # aggregated metrics for charts
│   ├── seed/                # management command: load data/materials
│   └── tests/
├── frontend/
│   ├── src/
│   │   ├── app/             # router, providers, auth
│   │   ├── brand/           # tokens, fonts, base components
│   │   ├── features/
│   │   │   ├── dashboard/
│   │   │   ├── floor-map/   # cinema-style beds, drag & drop
│   │   │   ├── timeline/    # beds × dates
│   │   │   ├── imports/
│   │   │   ├── guests/
│   │   │   ├── structure/   # CRUD camps/buildings/rooms, plan editor
│   │   │   ├── staff/
│   │   │   ├── sports-admin/
│   │   │   ├── sports-worker/
│   │   │   ├── instructor/
│   │   │   ├── exports/
│   │   │   └── audit/
│   │   └── i18n/            # ru.json, en.json, ky.json
│   └── public/
├── data/materials/          # case data (CSV, Excel shift lists)
├── docs/                    # SPEC, RULES, PLAN, DATA, case.pdf, brandbook
├── docker-compose.yml
├── .env.example
└── README.md
```

## 3. Модель данных

```
Camp(id, name, code, shift_warning_minutes=60)
Building(id, camp, code, name, purpose)               # П1..П4, Л1, Л2
Floor(id, building, number, is_female)
Room(id, floor, code, capacity, status[active|repair], plan_x, plan_y, plan_side)
Bed(id, room, code, number, partner_a→Employee?, partner_b→Employee?)

Department(id, name)
BuildingDepartment(building, department)               # rule S1 mapping, editable

Employee(id, tab_number UNIQUE, email UNIQUE NULL, full_name, sex[M|F],
         department, position, category[ITR|WORKER], camp, shift[DAY|NIGHT],
         rotation_group, partner→Employee?, is_active, manual_overrides JSON)

User(id, email, role, camp?, employee?, guest_booking?)
GuestBooking(id, external_id, full_name, sex, organization, purpose,
             date_from, date_to, email?, camp?, access_code_hash, status)

Stay(id, bed, employee? | guest_booking?, date_from, date_to,
     status[proposed|confirmed|cancelled], source[auto|manual|import],
     score, reason JSON, rules_applied JSON, confirmed_by, import_batch?)
  CONSTRAINT EXCLUDE USING gist (bed WITH =, daterange(date_from, date_to) WITH &&)
             WHERE status != 'cancelled'                                    # H7

RuleConfig(code, enabled, is_hard, weight, params JSON)   # S1..S6

ImportBatch(id, file_name, file_hash, shift_date, uploaded_by, status, stats JSON)
ImportRow(id, batch, sheet[arrival|departure], row_no, raw JSON, status, errors JSON, diff JSON)
PendingDecision(id, kind, person, reason, import_batch?, resolved_by?)   # «Требует решения»

SportObject(id, camp, name, layout_template, layout JSON, capacity)
ActivityType(id, name, requires_booking, has_instructor, cancel_window_minutes)
Section(id, sport_object, activity_type, instructor→User?, capacity_override?, teams_count?, team_size?)  # команды — SP21
ScheduleTemplate(id, section, weekday, start, end)
Session(id, section, starts_at, ends_at, capacity, version)
Booking(id, session, user, seat_code?, status, created_offline, attended)
  UNIQUE(session, user) WHERE status in (booked, pending)                   # SP4
  UNIQUE(session, seat_code) WHERE status in (booked, pending)
Interest(id, session, user, created_at)                                      # SP10

ServiceRequest(id, user, camp, bed, location, category, description, photo, status[accepted|in_progress|done|cancelled], resolution_comment, handled_by, created_at, updated_at, done_at)
Notification(id, user, kind, payload JSON, read_at, emailed_at)
AuditLog(id, actor, action, object_type, object_id, before JSON, after JSON, reason, at)
ExportTemplate(id, owner, report, fields JSON, format, filters JSON)
```

## 4. API (DRF, `/api/v1/`)

| Группа | Эндпоинты |
|---|---|
| Auth | `POST auth/google`, `POST auth/guest`, `POST auth/demo`, `GET auth/me`, `POST auth/logout` |
| Структура | CRUD `camps`, `buildings`, `floors`, `rooms`, `beds`; `PATCH rooms/{id}/position`; `GET floors/{id}/map?date=` |
| Сотрудники | CRUD `employees`; `POST employees/{id}/deactivate`; `POST employees/{id}/link-email` |
| Импорт | `POST imports` (файл) → отчёт; `GET imports/{id}`; `PATCH imports/{id}/rows/{row}` (исправить); `POST imports/{id}/apply` |
| Расселение | `GET stays?date=&camp=`; `POST stays/{id}/confirm`; `POST stays/confirm-bulk`; `POST stays/move`; `POST stays/{id}/checkout`; `GET beds/{id}/candidates-for/{person}`; `GET pending-decisions` |
| Гости | CRUD `guest-bookings`; `POST guest-bookings/{id}/assign`; `POST guest-bookings/{id}/reissue-code` |
| Правила | `GET/PATCH rules` |
| Календарь | `GET timeline?camp=&from=&to=` |
| Спорт (админ) | CRUD `sport-objects`, `activity-types`, `sections`, `schedule-templates`; `POST sections/{id}/generate-sessions` |
| Спорт (вахтовик) | `GET sessions/available`; `POST bookings`; `POST bookings/recurring`; `DELETE bookings/{id}`; `POST interests`; `POST bookings/sync` (офлайн) |
| Инструктор | `GET sessions/{id}/roster`; `POST sessions/{id}/attendance` |
| Прочее | `GET dashboard`; `GET search?q=`; `GET notifications`; `GET audit`; `POST exports`; CRUD `export-templates` |

Все ответы с ошибками правил содержат `rule_code` и человекочитаемый текст на языке пользователя.

## 5. Ключевые технические решения

1. **Двойное заселение невозможно на уровне БД** — `EXCLUDE USING gist` по койке и диапазону дат (H7).
2. **Лимит занятия** — `select_for_update()` строки `Session` + подсчёт активных записей в одной транзакции + уникальные индексы (SP3, SP4).
3. **Движок расселения — чистая функция** `allocate(people, beds, stays, rules) -> proposals`, без обращения к БД внутри. Легко тестировать, детерминирован.
4. **Импорт идемпотентен** — `file_hash` + дата вахты, повторная загрузка сравнивается с предыдущей.
5. **Каждое изменение через сервисный слой**, который пишет `AuditLog`. Во вьюхах бизнес-логики нет.
6. **Права проверяются на сервере** (DRF permissions + фильтрация queryset по лагерю/секциям).
7. **Офлайн**: service worker кэширует оболочку и `GET`-ответы вахтовика; записи без сети кладутся в IndexedDB и отправляются в `bookings/sync`.

## 6. Этапы

### Этап 0. Каркас
- [ ] Django-проект, приложения, настройки через `.env`, PostgreSQL в Docker
- [ ] Vite + React + TS, роутинг, бренд-токены, шрифт Onest
- [ ] `docker compose up` поднимает всё
- [ ] CI: линтеры (ruff, eslint), тесты

### Этап 1. Структура и данные
- [ ] Модели лагерей, зданий, этажей, комнат, коек
- [ ] Модели сотрудников, сменщиков
- [ ] Команда `manage.py seed_materials` грузит `data/materials` (комнаты, койки, сотрудники, заселение на 10.12, брони, спорт)
- [ ] CRUD структуры в API + админка
- [ ] Демо-вход по ролям

### Этап 2. Импорт и расселение (ядро)
- [ ] Парсер Excel (шапка 3 строки) + проверки из RULES 1.6
- [ ] Diff с прошлой загрузкой и с ручными правками
- [ ] Движок `allocate` с жёсткими и мягкими правилами
- [ ] «Требует решения» с причинами
- [ ] Подтверждение одной кнопкой и по одному
- [ ] Журнал
- [ ] Тесты: каждое правило H1–H8, S1–S6, все 16 списков из материалов прогоняются последовательно без нарушений

### Этап 3. Интерфейс коменданта
- [ ] Дашборд с карточками и графиками
- [ ] Схема этажа «как в кино», легенда, подсветка допустимых коек
- [ ] Перетаскивание с проверкой и причиной
- [ ] Карточка койки, фильтры, поиск, Ctrl+K
- [ ] Календарь «койки × даты»
- [ ] Экран импорта: отчёт, ошибки, исправление, diff
- [ ] Гости: брони, назначение, блокировка при нехватке
- [ ] Редактор плана этажа

### Этап 4. Спорт
- [ ] Объекты, типы, секции, шаблоны расписания, генерация занятий
- [ ] Запись с блокировкой строки, отмена, окно отмены
- [ ] Проверка смены, пересечений, предупреждение 60 минут
- [ ] Регулярная запись
- [ ] Желающие и уведомление при отмене
- [ ] Отметка инструктора
- [ ] Шаблоны вида: карточки, сетка мест, поле с командами, зал с тренажёрами
- [ ] Тест на гонку: 50 параллельных запросов на последнее место → ровно одна успешная запись

### Этап 5. Вахтовик и PWA
- [ ] Мобильный интерфейс: крупные элементы, 2 нажатия
- [ ] Моя койка, мои записи, расписание
- [ ] Офлайн-кэш и синхронизация записей
- [ ] i18n RU/EN/KG

### Этап 6. Вход, уведомления, выгрузки
- [ ] Google OAuth, привязка почты, отказ при неизвестной почте
- [ ] Коды гостей
- [ ] Уведомления в приложении и email
- [ ] Конструктор выгрузки xlsx/csv/pdf с шаблонами

### Этап 7. Прод
- [ ] Docker-образы для прода, gunicorn, nginx, HTTPS
- [ ] `DEMO_LOGIN=false`, секреты в окружении
- [ ] Деплой на хостинг, инструкция

## 7. Сценарий демонстрации (5 минут)

1. Вход как комендант (демо). Дашборд: заполненность, «Требует решения».
2. Загрузка `Вахта_2026-12-12.xlsx` → отчёт: 137 заезд, 135 выезд, 2 новичка.
3. Расселение за секунду. Подтверждение одной кнопкой. Новичок 2019 получил койку — карточка показывает правила и балл.
4. Календарь: 50 подрядчиков 14–20.12 против 49 свободных коек в П4 — система заранее показывает нехватку.
5. Схема этажа: комендант перетаскивает человека на койку с другой сменой → красная подсветка «H2: в комнате ночная смена».
6. Телефон вахтовика: запись на волейбол. 15-й получает «мест нет» и кнопку «Хочу записаться».
7. Инструктор отмечает посещение.
8. Выгрузка расселения в Excel.

## 8. Риски

| Риск | Что делаем |
|---|---|
| Почт сотрудников нет в материалах | Демо-вход, привязка почты вручную, колонка «Почта» в импорте |
| Нет бэкапов | Зафиксировано в SPEC, включить у хостинга одной настройкой |
| Подразделения без корпуса в Прил. 1 | Настраиваемое соответствие, значения по умолчанию в RULES 1.3 |
| Жюри проверяет на новых данных | Строгая проверка файла, понятные ошибки, никаких падений на неизвестных значениях |
| PWA офлайн-запись может не подтвердиться | Явный статус «ожидает подтверждения» и уведомление |
