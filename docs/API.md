# API-контракт

Договор между backend и frontend. База — `/api/v1/`. JSON, даты `YYYY-MM-DD`, время ISO 8601 с часовым поясом.
Если код и документ расходятся — сначала обновить документ (см. `CLAUDE.md`).

## Общее

- Авторизация: `Authorization: Bearer <access>` (JWT). Обновление: `POST auth/refresh {refresh}` → `{access, refresh}`.
- Язык ответа: заголовок `Accept-Language: ru|en|ky`.
- Нарушение правила: HTTP 409 `{"rule_code": "H2", "detail": "переведённый текст", "params": {...}}`.
- Ошибка проверки: HTTP 400 `{"code": "...", "detail": "...", "params": {...}}` или стандартный DRF `{field: [errors]}`.
- Нет прав: 403. Не найдено / чужой лагерь: 404.
- Списки без пагинации, если не сказано иное. Большие списки (`employees`, `audit`, `stays`) — `?page=&page_size=` → `{count, results: [...]}`.
- Объект «человек» в ответах (`Person`):
  ```json
  {"type": "employee|guest", "id": 12, "tab_number": "1002", "external_id": null, "full_name": "…", "sex": "M|F",
   "department": "ЗИФ", "position": "…", "category": "ITR|WORKER", "shift": "DAY|NIGHT", "rotation_group": "3Б",
   "camp_id": 1, "organization": null}
  ```
- Причина (`Reason`): `{"code": "own_bed|best_score|manual|initial_state|...", "text": "переведённый текст", "params": {...}}`.
- Применённые правила (`rules_applied`): `[{"code": "S1", "points": 40, "text": "…"}]`.

## Auth (accounts)

| Метод | Путь | Тело / ответ |
|---|---|---|
| GET | `auth/config` | `{demo_login: bool, google_client_id: str}` — без авторизации |
| POST | `auth/demo` | `{username}` или `{role}` → `{access, refresh, user: Me}`. Только при `DEMO_LOGIN=true` (A8), иначе 403 |
| GET | `auth/demo-users` | `[{username, role, full_name, camp_name}]` — только при `DEMO_LOGIN=true` |
| POST | `auth/google` | `{credential}` (Google ID token) → `{access, refresh, user}`; неизвестная почта → 403 `rule_code: A2` |
| POST | `auth/guest` | `{booking_id: "Г-003", code: "123456"}` → `{access, refresh, user}`; вне дат брони → 403 `A3` |
| GET | `auth/me` | `Me = {id, username, full_name, email, role, camp, camp_name, employee, guest_booking, language, is_demo}` |
| POST | `auth/logout` | `{refresh}` → 204 |
| GET | `auth/unknown-logins` | список попыток входа с неизвестной почтой (суперадмин) |

## Структура (camps)

- CRUD `camps`, `buildings?camp=`, `floors?building=`, `rooms?floor=&building=&camp=&code=`, `beds?room=&code=` (`code` — точный код комнаты или койки, чтобы показать её в 3D-здании там, где известен только код, например в заявке).
- `Room = {id, floor, code, capacity, status: "active|repair", plan_x, plan_y, plan_side, beds_count}`.
- `PATCH rooms/{id}/position {plan_x, plan_y, plan_side}`.
- `POST rooms/{id}/set-status {status, reason}` — перевод в ремонт отправляет текущих жильцов в «Требует решения».
- `Bed = {id, room, code, number, partner_a, partner_b, status: "active|repair|broken"}`.
- `POST beds/{id}/set-status {status, reason}` — койка на ремонт / сломана / снова работает (H5); жильцы неработающей койки уходят в «Требует решения».
- Удаление здания/этажа/комнаты/койки, где кто-то живёт или есть будущее заселение → 409 `{code: "in_use"}`.
- CRUD `building-departments` — соответствие корпус → подразделения (S1).
- `GET floors/{id}/map?date=YYYY-MM-DD` (housing). `booked` — койка сегодня свободна, но есть будущее заселение; `pending` — текущее проживание ещё не подтверждено комендантом:
  ```json
  {"floor": {"id", "number", "is_female", "building": {"id", "code", "camp_id"}},
   "date": "2026-12-12",
   "rooms": [{"id", "code", "capacity", "status", "plan_x", "plan_y", "plan_side", "shift": "DAY|NIGHT|null",
              "beds": [{"id", "code", "number", "state": "free|occupied|partner_away|guest|repair",
                        "status": "active|repair|broken", "booked": false, "pending": false,
                        "is_assigned": true,
                        "partners": [Person, Person],
                        "stay": {"id", "status": "proposed|confirmed", "date_from", "date_to", "person": Person} | null,
                        "next_stay": {...} | null}]}]}
  ```
  `state`: `free` — свободна; `occupied` — занята; `partner_away` — закреплена, но на дату никого (сменщик дома); `guest` — живёт гость; `repair` — комната или сама койка не работает (`status` койки уточняет: `repair` — ремонт, `broken` — сломана).

## Сотрудники (staff)

- `GET employees?search=&camp=&department=&shift=&sex=&category=&is_active=&page=` → пагинация, элементы `Person` + `{email, is_active, partner: {id, tab_number, full_name}|null, bed_code, manual_overrides}`.
- `POST/PATCH employees` — ручные правки пишутся в `manual_overrides`.
- `POST employees/{id}/deactivate {reason}` — койка и записи освобождаются (Q14).
- `POST employees/{id}/link-email {email}`.
- `GET departments`.

## Расселение (housing)

- `GET stays?date=&camp=&building=&status=&person=` → `Stay[]`:
  `{id, bed: {id, code, room_code, building_code, camp_id}, person: Person, date_from, date_to, status, source, score, reason: Reason, rules_applied, confirmed_by, confirmed_at}`.
- `POST stays/{id}/confirm` → `Stay`.
- `POST stays/confirm-bulk {ids?: [..], import_batch?: id, camp?: id}` → `{confirmed: n}`. Без `ids` подтверждает все нормальные предложения (не спорные).
- `POST stays/check {person: {type, id}, bed_id, date_from, date_to, stay_id?}` → результат проверки без изменений:
  `{ok: bool, violations: [{rule_code, text}], warnings: [{rule_code, text, points}], score}` — для подсветки при перетаскивании.
- `POST stays/move {stay_id, bed_id, date_from?, reason?}` → `Stay`; нарушение → 409 с `rule_code`. Мягкие нарушения требуют `reason` (400 `code: reason_required`).
- `POST stays/assign {person: {type, id}, bed_id, date_from, date_to, reason?}` → `Stay` (ручное назначение из «Требует решения»).
- `POST stays/{id}/checkout {date, reason}` — досрочный выезд; `POST stays/{id}/extend {date_to, reason}`; `POST stays/{id}/cancel {reason}` — отменить предложение (человек → «Требует решения»).
- `GET beds/{id}/candidates-for?person_type=employee&person_id=&date_from=&date_to=` и
  `GET candidates?person_type=&person_id=&date_from=&date_to=&floor=` → `[{bed_id, bed_code, ok, score, violations, warnings}]` — для подсветки допустимых коек на схеме.
- `GET beds/{id}` → карточка: `{bed, room, partners: [Person], current: Stay|null, history: Stay[], future: Stay[]}`.
- `GET pending-decisions?camp=&kind=&resolved=false` → `[{id, kind, person: Person, camp_id, date_from, date_to, rule_code, reason: Reason, created_at, import_batch}]`.
- `POST pending-decisions/{id}/resolve {resolution}`.
- `GET timeline?camp=&building=&from=&to=` →
  `{from, to, beds: [{id, code, room_code, building_code, floor_is_female}], items: [{bed_id, stay_id, person: Person, date_from, date_to, status, kind: "employee|guest"}],
    shortages: [{date, kind: "female|guest|total", needed, free, missing}]}`.
- `GET rules` → `[{code, enabled, is_hard, weight, params}]` (S1…S6); `PATCH rules/{code}`.

## Гости (housing)

- CRUD `guest-bookings?status=&date=&organization=`: `{id, external_id, full_name, sex, organization, purpose, date_from, date_to, email, camp, status, block_reason, stay: Stay|null}`.
- `GET guest-bookings/{id}/options?camp=` → допустимые койки `[{bed_id, bed_code, room_code, building_code, score}]` (по умолчанию П4, женщинам — женский этаж).
- `POST guest-bookings/{id}/assign {bed_id, camp?}` → `Stay`.
- `POST guest-bookings/assign-group {booking_ids: [], camp, bed_ids?: []}` — группа одной организации рядом.
- `GET guest-bookings/shortage?from=&to=&camp=` → `[{date, female_needed, female_free, total_needed, total_free, missing}]`.
- `POST guest-bookings/{id}/reissue-code` → `{code}` (показывается один раз).

## Импорт (imports)

- `POST imports` (multipart `file`) → `ImportBatch`:
  ```json
  {"id", "file_name", "shift_date", "status": "parsed|applied|rejected|superseded", "uploaded_at", "applied_at",
   "file_errors": [{"code", "text"}],
   "stats": {"arrival": 137, "departure": 135, "errors": 0, "warnings": 2, "newcomers": 2, "changed": 0, "unchanged": 0},
   "is_repeat": false, "previous": null}
  ```
- `GET imports` — история. `GET imports/{id}` — партия + `rows: [{id, sheet: "arrival|departure", row_no, raw, status, errors, warnings, diff, is_newcomer}]`.
- `PATCH imports/{id}/rows/{row_id} {raw: {...}, diff_choices?: {field: "system|file"}}` → строка с повторной проверкой.
- `POST imports/{id}/apply` → `{stats: {released, allocated, own_bed, pending, newcomers_created}, proposals: Stay[], decisions: PendingDecision[]}`.
  Применение: выезды закрывают проживания, заезды проходят через движок, всё — в статусе `proposed`.

## Спорт (sports)

- CRUD `sport-objects`, `activity-types`, `sections`, `schedule-templates`.
- `POST sections/{id}/generate-sessions {weeks: 4}`; `PATCH sessions/{id}` (лимит/время → `{session, affected: [Booking]}`).
- `GET sessions/available?date_from=&date_to=` (вахтовик/гость) →
  `[{id, section: {id, name, activity_type, layout_template, instructor_name}, object: {id, name}, starts_at, ends_at, capacity, booked, free,
     my_booking: {id, status, seat_code}|null, can_book: bool, block: {rule_code, text}|null, warning: {rule_code: "SP7", text}|null, interested: bool}]`.
- `GET sessions?section=&from=&to=` (админ), `GET sessions/{id}` → + `layout`, занятые места `taken_seats`.
- `POST bookings {session, seat_code?, team_name?}` → `Booking {id, session, status, seat_code, warning}`; мест нет → 409 `SP3`. Запись в пустую команду без `team_name` → `SP19`.
- `PUT sessions/{id}/layout {layout?, capacity?, dry_run?, reason?}` (инструктор секции, админ спорта, SP20) → `{session: SessionDetail, check: {capacity, booked, seats}, saved: bool}`. `layout` — схема как у объекта (для «Карточек» не нужна, передаётся `capacity`). `dry_run: true` — только проверка правил, без сохранения. Нарушение → 409 `SP20` с `params.seats` (места с записями).
- `POST sessions/{id}/team-name {team, name}` (инструктор секции, админ спорта, SP19) → `SessionDetail`. Пустую команду назвать нельзя → `SP19`.
- `POST bookings/recurring {section, weekdays: [1,3], until?}` → `{created: [Booking], failed: [{session_id, starts_at, rule_code, text}]}` (SP17).
- `DELETE bookings/{id}` (вахтовик, SP8) или `POST bookings/{id}/cancel {reason}` (админ после окна, SP9).
- `GET bookings/my` → мои записи.
- `POST interests {session}` (SP10). 
- `POST bookings/sync {items: [{client_id, session, seat_code?, team_name?, created_at}]}` → `{results: [{client_id, status: "booked|rejected", booking?, rule_code?, text?}]}` (SP18).
- `GET sessions/{id}/roster` (инструктор) → `{session, bookings: [{id, user, full_name, room_code, attendance}], interested: [...]}`; `POST sessions/{id}/attendance {items: [{booking, attendance: "attended|no_show"}], reason?}` (SP13).
- `GET my/bed` (вахтовик/гость) → `{stay: Stay|null, next_stay: Stay|null, partner: Person|null, roommates: [Person]}`.
- `GET my/floor` (вахтовик/гость) → карта этажа своей текущей (или ближайшей) койки в формате `floors/{id}/map`, но обезличенная: у коек только `state`, `code`, `booked`, `pending` и `mine`, без людей и проживаний; плюс `my_bed_id`, `my_room_id`. Нет койки → `{floor: null, rooms: [], my_bed_id: null, my_room_id: null}`.

## Заявки (service_requests)

- `GET service-requests?status=` → вахтовик и гость: свои заявки; комендант и суперадмин: заявки своего лагеря (суперадмин: `?camp=`). Элемент: `{id, category, description, status, location, has_photo, author_name, resolution_comment, created_at, updated_at, done_at}`. `category`: `broken|water_heat|cleaning|bedding|noise|other`, `status`: `accepted|in_progress|done|cancelled`.
- `POST service-requests` (multipart: `category`, `description`, `photo` необязательно) — только вахтовик и гость. Нарушения: RQ1, RQ2, RQ4.
- `POST service-requests/{id}/cancel` — автор, из «принята» (RQ3).
- `POST service-requests/{id}/set-status {status, comment}` — комендант и суперадмин своего лагеря; только вперёд (RQ3).
- `GET service-requests/{id}/photo` — файл фото, только автору и коменданту лагеря. Прямого публичного URL у фото нет.

## Прочее

- `GET dashboard?camp=` → `{occupancy: [{camp_id, camp, building, beds, occupied, free}], arrivals_7d: [{date, arrivals, departures}], pending: {total, by_kind}, sport_today: [{session_id, name, starts_at, booked, capacity}], recent_audit: [AuditLog], occupancy_30d: [{date, occupied, total}], sport_weekly: [{week, attended, no_show}], import_funnel: {uploaded, allocated, pending}}`.
- `GET search?q=` → `{people: [Person + bed_code], rooms: [{id, code, floor_id}], bookings: [{id, external_id, full_name}]}`.
- `GET notifications?unread=1` → `[{id, kind, payload, created_at, read_at}]`; `POST notifications/{id}/read`; `POST notifications/read-all`.
- `GET audit?object_type=&object_id=&actor=&from=&to=&page=` → пагинация `{actor_name, action, object_type, object_id, object_label, object_ref, before, after, reason, at}`. `object_label` — как объект называют люди (`П1-209-2`, ФИО, `Г-003 …`; у удалённого — из снимка `before`), `null`, если неизвестно. `object_ref` — где открыть на схеме этажа: `{floor, room?, bed?, person?, date?}` (`person` = `employee:<id>` / `guest:<id>`) или `null`. Те же поля в `dashboard.recent_audit`.
- `GET assistant` → `{enabled}` (любой вошедший; `false`, если в окружении нет `GEMINI_API_KEY`). `POST assistant {messages: [{role: user|assistant, text}], page?, lang?}` → `{reply}`. Последнее сообщение — от пользователя; на модель уходят последние 12 сообщений, каждое до 2000 знаков. Ошибки: 400 `invalid`, 503 `assistant_off`, 502 `assistant_unavailable`, 429 — больше `ASSISTANT_RATE` (по умолчанию 20/мин) на пользователя.
- `GET exports/reports` → `[{code, fields: [{key, label}]}]`; `POST exports {report, fields, format: xlsx|csv|pdf, filters}` → файл; CRUD `export-templates`.

## Уточнения по реализации

Зафиксировано после реализации; имеет приоритет над разделами выше.

### Общее
- Пути без завершающего слэша (`rooms/5`, не `rooms/5/`); housing и sports принимают оба варианта.
- Пагинация: `{count, next, previous, results}`. Всегда пагинируются `stays`, `employees`, `audit`.
- Тексты ошибок переводятся по `Accept-Language` (файлы `backend/locale/*`, скрипт `backend/scripts/i18n.py`).
- `GET users?role=instructor` → `[{id, username, full_name, role}]` (суперадмин, админ спорта, отдел кадров) — для выбора инструктора секции.
- `auth/unknown-logins/{id}/resolve {employee}` — привязать почту из неудачной попытки входа к сотруднику.

### Сотрудники
- Ответы `POST/PATCH employees` содержат `warnings: [{code: "same_name", text, params}]`; элементы списка — `department_id`.
- Дубликат табельного номера или почты → 400 `duplicate_tab_number` / `duplicate_email`.

### Структура
- Создание комнаты создаёт койки `<комната>-<n>`; `POST beds {room}` добавляет койку и увеличивает вместимость.
- `GET camps` доступен всем авторизованным (свой лагерь), остальные справочники — ролям управления.

### Расселение
- Карточка койки — `GET beds/{id}/card` (`beds/{id}` занят CRUD структуры).
- `Stay` дополнительно: `contested` (нарушено мягкое правило — не подтверждается массово), `import_batch`. Фильтры `?import_batch=`, `?contested=1`.
- `confirm-bulk` без `ids` пропускает спорные (`contested`) предложения.
- Кандидаты дополнительно: `rules_applied`, `room_code`, `building_code`, `floor_id`.
- H2 строже текста: в комнату, закреплённую за парами другой смены, посторонний не заселяется (`H2_reserved`). H7 действует и на человека: нельзя занимать две койки одновременно.
- S5 нельзя сделать жёстким — только баллы.
- Уведомления жильцу: `bed_assigned`, `bed_moved` с `params: {bed, date_from, date_to}`.

### Гости
- `DELETE guest-bookings/{id}` отменяет бронь (не удаляет).
- Варианты коек дополнительно: `is_default`, `warnings`. `POST guest-bookings/refresh-blocking` пересчитывает блокировки (выполняется и автоматически при изменении броней).

### Импорт
- Партия дополнительно: `is_identical`. Повторная загрузка того же файла создаёт новую партию со ссылкой на прошлую, все строки `unchanged`; применение ничего не создаёт. Пропавшие из файла строки — `diff.change = "removed"`, их предложения снимаются.
- Статистика применения дополнительно: `already_housed`, `not_living`, `removed`.
- Комендант применяет только строки своего лагеря; партия становится `applied`, когда обработаны все лагеря.

### Спорт
- Поля: `cancel_window_minutes`; шаблон расписания `{section, weekday (0 = пн), start, end}`; секция `{sport_object, activity_type, name, instructor, instructor_name, capacity_override, cancel_window_minutes, teams_count, team_size}`; `teams_count` и `team_size` обязательны для объекта «Поле с командами» (SP21), лимит секции = `teams_count × team_size` ≤ `capacity` объекта.
- Схема объекта (`layout`): места `{seats: [{code}]}`; поле с командами — у объекта только `{sport: football|volleyball|basketball}` (другой вид спорта — ошибка `invalid_layout`) и `capacity` (вместимость площадки), команды `{teams: [{code, size}]}` строятся из секции (`T1`…`Tn`, коды мест `T1-3`, SP21) и могут быть изменены в занятии (SP20); тренажёры `{machines: [{code, name}]}`; карточки — лимит `capacity`, места — шкафчики `"1"`…`"capacity"` (в `seats` занятия; `seat_code` записи — номер шкафчика).
- `GET sessions/{id}` дополнительно: `layout_template`, `seats`, `taken_seats`, `team_names: {код команды: название}`, `layout_overridden` (у занятия своя схема, SP20); `layout` и `seats` — уже с учётом схемы занятия. В `GET sessions/{id}/roster` — `team_names`; в `GET bookings/my` — `team_name` записи. Пустой `seat_code` — место назначается автоматически; для команд можно передать только код команды.
- `POST bookings` для админа спорта принимает `user` и `reason`. Запись после начала занятия — 409 `SP9` c `params.code = "closed"`; отменённое занятие — `rule_code: "cancelled"`.
- `POST bookings/recurring {section, weekdays: [0..6], template?, until?, team_name?}`; `until` по умолчанию — конец текущего или следующего проживания.
- `GET bookings/my?active=1&from=` — элементы с `session_info` (в т. ч. `cancel_window_minutes`). Статусы записи: `booked|pending|cancelled|rejected`, посещение — отдельное поле `attendance: attended|no_show|""`.
- `PATCH sessions/{id}` → `{session, affected: [{user, seat_code, ...}]}`.
- Дополнительно: `POST sessions/{id}/cancel {reason}`, `GET interests`, `DELETE interests/{session_id}`, `GET notifications/unread-count`, `?kind=&limit=` для уведомлений.
- `POST interests` при свободных местах → 400 `seats_available`.
- Офлайн-синхронизация идемпотентна по `client_id`; отклонённая запись хранится со статусом `rejected`.
