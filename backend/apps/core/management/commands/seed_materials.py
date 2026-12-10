"""Load case materials from data/materials into the database.

Usage: python manage.py seed_materials [--dir PATH] [--flush] [--no-demo-users]

Idempotent: re-running updates existing rows by natural keys (codes, tab numbers, booking ids).
"""

from datetime import time
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils.text import slugify

from apps.camps.models import Bed, Building, BuildingDepartment, Camp, Floor, Room, RoomStatus
from apps.core.materials import (
    WEEKDAY_MAP,
    YES,
    norm_category,
    norm_sex,
    norm_shift,
    parse_date,
    read_csv,
)
from apps.housing.models import GuestBooking, GuestBookingStatus, RuleConfig, Stay, StaySource, StayStatus
from apps.sports.models import ActivityType, LayoutTemplate, ScheduleTemplate, Section, SportObject
from apps.staff.models import Department, Employee

DEFAULT_RULES = [
    # code, weight, params
    ("S1", 40, {}),
    ("S2", 20, {}),
    ("S3", -50, {}),
    ("S4", 15, {}),
    ("S5", 10, {}),
    ("S6", -30, {}),
]

# Default Appendix 1 mapping (RULES 1.3). Editable in admin; applied only to buildings that exist.
# Departments not named in Appendix 1 go to the third building by default (see RULES 1.3 note).
DEFAULT_BUILDING_RULES = {
    "П1": [{"category": "ITR"}],
    "П2": [{"department": "ЗИФ"}, {"department": "Энергетика и ГЭС"}, {"department": "Ремонтная служба"}],
    "П3": [
        {"department": "Транспорт"}, {"department": "Хозслужба"}, {"department": "Медслужба"},
        {"department": "Служба безопасности"}, {"department": "Охрана труда"}, {"department": "Экология"},
        {"department": "Геотехническая служба"}, {"department": "ИТ и АСУ"}, {"department": "Рудник"},
        {"sex": "F"},
    ],
    "П4": [{"is_guest": True}],
    "Л1": [{"department": "Рудник", "shift": "DAY"}, {"shift": "DAY"}],
    "Л2": [{"department": "Рудник", "shift": "NIGHT"}, {"shift": "NIGHT"}],
}

FREE_VISIT_NAMES = {"свободное посещение"}


def camp_code(name: str) -> str:
    return slugify(name, allow_unicode=True)[:50] or name


class Command(BaseCommand):
    help = "Load case materials (rooms, beds, employees, current stays, guest bookings, sport) into the DB"

    def add_arguments(self, parser):
        parser.add_argument("--dir", default=str(settings.MATERIALS_DIR))
        parser.add_argument("--flush", action="store_true", help="Delete housing/sport data before loading")
        parser.add_argument("--no-demo-users", action="store_true")

    @transaction.atomic
    def handle(self, *args, **opts):
        base = Path(opts["dir"])
        if opts["flush"]:
            self._flush()
        self.camps: dict[str, Camp] = {}
        self._load_rooms(base / "комнаты.csv")
        self._load_employees(base / "сотрудники.csv")
        self._load_beds(base / "койко_места.csv")
        self._load_guests(base / "гости_брони.csv")
        self._load_stays(base / "заселение_на_10.12.2026.csv", base)
        self._load_rules()
        self._load_building_rules()
        self._load_sport(base / "спорт_объекты.csv", base / "спорт_расписание.csv")
        if not opts["no_demo_users"]:
            from apps.accounts.services import ensure_demo_users

            ensure_demo_users()
        self._post_seed_hooks()
        self.stdout.write(self.style.SUCCESS(
            f"Seeded: camps={Camp.objects.count()} rooms={Room.objects.count()} beds={Bed.objects.count()} "
            f"employees={Employee.objects.count()} guests={GuestBooking.objects.count()} stays={Stay.objects.count()} "
            f"sport_objects={SportObject.objects.count()}"
        ))

    # ------------------------------------------------------------------
    def _flush(self):
        from apps.housing.models import PendingDecision
        from apps.imports.models import ImportBatch
        from apps.sports.models import Booking, Interest, Session

        Interest.objects.all().delete()
        Booking.objects.all().delete()
        Session.objects.all().delete()
        ScheduleTemplate.objects.all().delete()
        Section.objects.all().delete()
        SportObject.objects.all().delete()
        PendingDecision.objects.all().delete()
        Stay.objects.all().delete()
        ImportBatch.objects.all().delete()
        Bed.objects.all().delete()
        Room.objects.all().delete()
        Floor.objects.all().delete()
        BuildingDepartment.objects.all().delete()
        Building.objects.all().delete()

    def _camp(self, name: str) -> Camp:
        name = name.strip()
        if name not in self.camps:
            camp, _ = Camp.objects.get_or_create(name=name, defaults={"code": camp_code(name)})
            self.camps[name] = camp
        return self.camps[name]

    def _load_rooms(self, path):
        for row in read_csv(path):
            camp = self._camp(row["Лагерь"])
            building, _ = Building.objects.get_or_create(camp=camp, code=row["Корпус"], defaults={"name": row["Корпус"]})
            floor, _ = Floor.objects.get_or_create(building=building, number=int(row["Этаж"]))
            is_female = row.get("Женский этаж", "").lower() in YES
            if floor.is_female != is_female and is_female:
                floor.is_female = True
                floor.save(update_fields=["is_female"])
            status = RoomStatus.REPAIR if "ремонт" in row.get("Статус", "").lower() else RoomStatus.ACTIVE
            Room.objects.update_or_create(
                floor=floor, code=row["Комната"], defaults={"capacity": int(row["Мест"]), "status": status}
            )

    def _load_employees(self, path):
        rows = read_csv(path)
        departments = {}
        for row in rows:
            dep_name = row["Подразделение"]
            if dep_name and dep_name not in departments:
                departments[dep_name], _ = Department.objects.get_or_create(name=dep_name)
            Employee.objects.update_or_create(
                tab_number=row["Таб. №"],
                defaults={
                    "full_name": row["ФИО"],
                    "sex": norm_sex(row["Пол"]) or "M",
                    "department": departments.get(dep_name),
                    "position": row.get("Должность", ""),
                    "category": norm_category(row.get("Категория", "")),
                    "camp": self._camp(row["Лагерь"]),
                    "shift": norm_shift(row.get("Смена", "")) or "DAY",
                    "rotation_group": row.get("Вахтовая группа", ""),
                    "is_active": True,
                },
            )
        by_tab = {e.tab_number: e for e in Employee.objects.all()}
        for row in rows:
            partner_tab = row.get("Сменщик (таб. №)", "")
            if partner_tab and partner_tab in by_tab:
                emp = by_tab[row["Таб. №"]]
                emp.partner = by_tab[partner_tab]
                emp.save(update_fields=["partner"])

    def _load_beds(self, path):
        rooms = {r.code: r for r in Room.objects.all()}
        by_tab = {e.tab_number: e for e in Employee.objects.all()}
        for row in read_csv(path):
            code = row["Койко-место"]
            room = rooms[row["Комната"]]
            number = int(code.rsplit("-", 1)[-1])
            Bed.objects.update_or_create(
                code=code,
                defaults={
                    "room": room,
                    "number": number,
                    "partner_a": by_tab.get(row.get("Закреплено за (таб. №)", "")),
                    "partner_b": by_tab.get(row.get("Сменщик (таб. №)", "")),
                },
            )

    def _load_guests(self, path):
        for row in read_csv(path):
            GuestBooking.objects.update_or_create(
                external_id=row["ID"],
                defaults={
                    "full_name": row["ФИО"],
                    "sex": norm_sex(row["Пол"]) or "M",
                    "organization": row.get("Организация", ""),
                    "purpose": row.get("Цель", ""),
                    "date_from": parse_date(row["Дата заезда"]),
                    "date_to": parse_date(row["Дата выезда"]),
                },
            )

    def _load_stays(self, path, base):
        if not path.exists():
            candidates = sorted(base.glob("заселение_на_*.csv"))
            if not candidates:
                return
            path = candidates[-1]
        beds = {b.code: b for b in Bed.objects.select_related("room__floor__building__camp")}
        by_tab = {e.tab_number: e for e in Employee.objects.all()}
        guests = {g.external_id: g for g in GuestBooking.objects.all()}
        for row in read_csv(path):
            bed = beds[row["Койко-место"]]
            person_id = row["Таб. № / ID"]
            kind = row.get("Кто", "").lower()
            date_from = parse_date(row["Заехал"])
            date_to = parse_date(row["Плановый выезд"])
            employee = guest = None
            if kind.startswith("гост") or person_id in guests:
                guest = guests[person_id]
                if guest.camp_id is None:
                    guest.camp = bed.room.floor.building.camp
                guest.status = GuestBookingStatus.ASSIGNED
                guest.save(update_fields=["camp", "status"])
            else:
                employee = by_tab[person_id]
            Stay.objects.update_or_create(
                bed=bed,
                date_from=date_from,
                status=StayStatus.CONFIRMED,
                defaults={
                    "employee": employee,
                    "guest_booking": guest,
                    "date_to": date_to,
                    "source": StaySource.IMPORT,
                    "reason": {"code": "initial_state", "params": {"file": path.name}},
                },
            )

    def _load_rules(self):
        for code, weight, params in DEFAULT_RULES:
            RuleConfig.objects.get_or_create(code=code, defaults={"weight": weight, "params": params})

    def _load_building_rules(self):
        departments = {d.name: d for d in Department.objects.all()}
        for building in Building.objects.all():
            specs = DEFAULT_BUILDING_RULES.get(building.code)
            if not specs or building.department_rules.exists():
                continue
            for spec in specs:
                dep = spec.get("department")
                if dep and dep not in departments:
                    continue
                BuildingDepartment.objects.create(
                    building=building,
                    department=departments.get(dep) if dep else None,
                    category=spec.get("category", ""),
                    shift=spec.get("shift", ""),
                    sex=spec.get("sex", ""),
                    is_guest=spec.get("is_guest", False),
                )
            if any(s.get("is_guest") for s in specs):
                building.is_guest_default = True
                building.save(update_fields=["is_guest_default"])

    def _load_sport(self, objects_path, schedule_path):
        free, _ = ActivityType.objects.get_or_create(
            name="Свободное посещение", defaults={"requires_booking": True, "has_instructor": False, "cancel_window_minutes": 60}
        )
        section_type, _ = ActivityType.objects.get_or_create(
            name="Секция", defaults={"requires_booking": True, "has_instructor": True, "cancel_window_minutes": 60}
        )
        types = {free.name.lower(): free, section_type.name.lower(): section_type}
        objects = {}
        for row in read_csv(objects_path):
            camp = self._camp(row["Лагерь"])
            name = row["Объект"]
            lname = name.lower()
            template = LayoutTemplate.CARDS
            sport = next((s for key, s in (("футбол", "football"), ("волейбол", "volleyball"),
                                           ("баскетбол", "basketball")) if key in lname), None)
            if sport:
                template = LayoutTemplate.TEAMS
            obj, _ = SportObject.objects.update_or_create(
                camp=camp, name=name, defaults={"capacity": int(row["Мест на одно занятие"]), "layout_template": template}
            )
            if template == LayoutTemplate.TEAMS and not obj.layout:
                # SP21: the object is only the field; two teams are set on its sections below.
                obj.layout = {"sport": sport}
                obj.save(update_fields=["layout"])
            objects[(camp.name, name)] = (obj, row.get("Инструктор", ""))
        for row in read_csv(schedule_path):
            key = (row["Лагерь"].strip(), row["Объект"])
            if key not in objects:
                continue
            obj, instructor_name = objects[key]
            type_name = row.get("Тип", "").strip()
            atype = types.get(type_name.lower())
            if atype is None:
                atype, _ = ActivityType.objects.get_or_create(name=type_name)
                types[type_name.lower()] = atype
            section, _ = Section.objects.get_or_create(
                sport_object=obj, activity_type=atype,
                defaults={"name": f"{obj.name} — {atype.name}", "instructor_name": instructor_name},
            )
            if obj.layout_template == LayoutTemplate.TEAMS and not section.teams_count:
                size = 5 if (obj.layout or {}).get("sport") == "basketball" else 14
                section.teams_count, section.team_size = 2, max(1, min(size, obj.capacity // 2))
                section.save(update_fields=["teams_count", "team_size"])
            h1, m1 = map(int, row["Начало"].split(":"))
            h2, m2 = map(int, row["Конец"].split(":"))
            ScheduleTemplate.objects.get_or_create(
                section=section, weekday=WEEKDAY_MAP[row["День"].strip().lower()[:2]], start=time(h1, m1), end=time(h2, m2)
            )

    def _post_seed_hooks(self):
        """Optional hooks implemented by other apps (sessions generation, etc.)."""
        try:
            from apps.sports.services import seed_hook as sports_seed_hook
        except ImportError:
            sports_seed_hook = None
        if sports_seed_hook:
            sports_seed_hook()
