"""Excel shift-list parser (RULES 1.6). Pure: bytes in, structured rows out. Never crashes on unknown values.

The header row and columns are located by names, not fixed positions; sheets by names «Заезд» / «Выезд».
"""

from __future__ import annotations

import io
import re
from dataclasses import dataclass, field
from datetime import date, datetime

ARRIVAL, DEPARTURE = "arrival", "departure"
SHEETS = {ARRIVAL: "заезд", DEPARTURE: "выезд"}

# column key -> accepted header spellings (normalized: lower case, no spaces/dots)
COLUMNS = {
    "no": ["№", "n", "no", "nп/п", "№п/п"],
    "tab_number": ["таб№", "табельныйномер", "табномер", "таб"],
    "full_name": ["фио", "фамилияимяотчество"],
    "sex": ["пол"],
    "department": ["подразделение"],
    "position": ["должность"],
    "shift": ["смена"],
    "camp": ["лагерь"],
    "date_from": ["датазаезда"],
    "date_to": ["датавыезда"],
    "note": ["примечание"],
}
REQUIRED_COLUMNS = list(COLUMNS)
HEADER_SCAN_ROWS = 20
DATE_IN_TEXT = re.compile(r"(\d{2})\.(\d{2})\.(\d{4})")
DATE_IN_NAME = re.compile(r"(\d{4})-(\d{2})-(\d{2})")


@dataclass
class ParsedSheet:
    rows: list[tuple[int, dict]] = field(default_factory=list)  # (excel row number, raw values by column key)
    title: str = ""


@dataclass
class ParsedFile:
    sheets: dict[str, ParsedSheet] = field(default_factory=dict)
    file_errors: list[dict] = field(default_factory=list)
    shift_date: date | None = None


def norm_header(value) -> str:
    text = str(value or "").strip().lower().replace("ё", "е")
    return re.sub(r"[\s.\-_:]", "", text)


def cell_text(value) -> str:
    """Cell to string: dates -> DD.MM.YYYY, integral floats -> int string."""
    if value is None:
        return ""
    if isinstance(value, datetime):
        return value.strftime("%d.%m.%Y")
    if isinstance(value, date):
        return value.strftime("%d.%m.%Y")
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def _match_column(header: str) -> str | None:
    for key, names in COLUMNS.items():
        if header in names:
            return key
    for key, names in COLUMNS.items():
        if key == "no":
            continue
        if any(header.startswith(n) for n in names if len(n) > 2):
            return key
    return None


def _find_header(ws) -> tuple[int | None, dict[str, int]]:
    for r_idx, row in enumerate(ws.iter_rows(min_row=1, max_row=HEADER_SCAN_ROWS, values_only=True), start=1):
        mapping: dict[str, int] = {}
        for c_idx, value in enumerate(row):
            key = _match_column(norm_header(value))
            if key and key not in mapping:
                mapping[key] = c_idx
        if "tab_number" in mapping and "full_name" in mapping:
            return r_idx, mapping
    return None, {}


def _sheet_for(wb, key: str):
    target = SHEETS[key]
    for ws in wb.worksheets:
        if ws.title.strip().lower() == target:
            return ws
    for ws in wb.worksheets:
        if target in ws.title.strip().lower():
            return ws
    return None


def parse_workbook(content: bytes, file_name: str = "") -> ParsedFile:
    from openpyxl import load_workbook

    result = ParsedFile()
    try:
        wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except Exception:  # not an xlsx / corrupted
        result.file_errors.append({"code": "unreadable", "params": {}})
        return result
    titles = []
    for key in (ARRIVAL, DEPARTURE):
        ws = _sheet_for(wb, key)
        if ws is None:
            result.file_errors.append({"code": "missing_sheet", "params": {"sheet": SHEETS[key].capitalize()}})
            continue
        header_row, mapping = _find_header(ws)
        if header_row is None:
            result.file_errors.append({"code": "missing_header", "params": {"sheet": ws.title}})
            continue
        missing = [k for k in REQUIRED_COLUMNS if k not in mapping]
        if missing:
            result.file_errors.append({"code": "missing_columns", "params": {"sheet": ws.title, "columns": missing}})
            continue
        sheet = ParsedSheet()
        for row in ws.iter_rows(min_row=1, max_row=header_row - 1, values_only=True):
            for v in row:
                if v:
                    sheet.title += f" {cell_text(v)}"
        titles.append(sheet.title)
        for r_idx, row in enumerate(ws.iter_rows(min_row=header_row + 1, values_only=True), start=header_row + 1):
            raw = {k: cell_text(row[i]) if i < len(row) else "" for k, i in mapping.items()}
            if not any(v for k, v in raw.items() if k != "no"):
                continue  # empty line
            sheet.rows.append((r_idx, raw))
        result.sheets[key] = sheet
    wb.close()
    result.shift_date = detect_shift_date(titles, file_name, result)
    return result


def detect_shift_date(titles, file_name: str, parsed: ParsedFile) -> date | None:
    for title in titles:
        m = DATE_IN_TEXT.search(title or "")
        if m:
            try:
                return date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
            except ValueError:
                pass
    m = DATE_IN_NAME.search(file_name or "")
    if m:
        try:
            return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        except ValueError:
            pass
    # Fallback: most common arrival date
    from collections import Counter

    from apps.core.materials import parse_date

    sheet = parsed.sheets.get(ARRIVAL)
    if sheet:
        dates = Counter(parse_date(raw.get("date_from")) for _, raw in sheet.rows)
        dates.pop(None, None)
        if dates:
            return dates.most_common(1)[0][0]
    return None
