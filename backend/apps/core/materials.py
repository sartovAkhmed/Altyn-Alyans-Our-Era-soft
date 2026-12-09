"""Readers for case materials (CSV: UTF-8 with BOM, ';' separator). No hardcoded ids/rooms here."""

import csv
from datetime import date, datetime
from pathlib import Path

SEX_MAP = {"м": "M", "ж": "F", "m": "M", "f": "F"}
SHIFT_MAP = {"дневная": "DAY", "ночная": "NIGHT", "day": "DAY", "night": "NIGHT"}
CATEGORY_MAP = {"итр": "ITR", "рабочий": "WORKER", "рабочие": "WORKER", "itr": "ITR", "worker": "WORKER"}
WEEKDAY_MAP = {"пн": 0, "вт": 1, "ср": 2, "чт": 3, "пт": 4, "сб": 5, "вс": 6}
YES = {"да", "yes", "true", "1"}


def read_csv(path: Path) -> list[dict]:
    with open(path, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f, delimiter=";")
        return [{(k or "").strip(): (v or "").strip() for k, v in row.items()} for row in reader]


def parse_date(value) -> date | None:
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value).strip()
    for fmt in ("%d.%m.%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def norm_sex(value: str) -> str | None:
    return SEX_MAP.get((value or "").strip().lower())


def norm_shift(value: str) -> str | None:
    return SHIFT_MAP.get((value or "").strip().lower())


def norm_category(value: str) -> str:
    return CATEGORY_MAP.get((value or "").strip().lower(), "WORKER")
