"""Translatable texts for import file errors, row errors and warnings (code + params, text rendered on demand)."""

from django.utils.translation import gettext_lazy as _

MESSAGES = {
    # whole-file errors
    "unreadable": _("Файл не читается как Excel (.xlsx)"),
    "missing_sheet": _("Нет листа «%(sheet)s»"),
    "missing_header": _("На листе «%(sheet)s» не найдена строка заголовков"),
    "missing_columns": _("На листе «%(sheet)s» нет колонок: %(columns)s"),
    # row errors
    "tab_required": _("Не указан табельный номер"),
    "sex_invalid": _("Пол должен быть М или Ж, а не «%(value)s»"),
    "shift_invalid": _("Смена должна быть Дневная или Ночная, а не «%(value)s»"),
    "camp_unknown": _("Лагерь «%(value)s» не найден"),
    "date_invalid": _("Дата «%(value)s» не в формате ДД.ММ.ГГГГ"),
    "date_order": _("Дата выезда должна быть позже даты заезда"),
    "duplicate_tab": _("Табельный номер %(tab)s повторяется в листе (строки %(rows)s)"),
    "partner_overlap": _("Сменщик %(partner)s тоже заезжает на эти даты (H7)"),
    "row_crash": _("Строку не удалось разобрать"),
    # row warnings
    "field_mismatch": _("Данные отличаются от справочника: %(fields)s"),
    "manual_override": _("Поле правили вручную, выберите значение: %(fields)s"),
    "newcomer": _("Новый сотрудник: будет создан в справочнике"),
    "same_name": _("Сотрудник с таким же ФИО уже есть (таб. № %(tabs)s)"),
    "in_both_sheets": _("Человек есть и в «Заезде», и в «Выезде»"),
    "not_in_directory": _("Сотрудника нет в справочнике: выезд пропущен"),
    "not_living": _("Сотрудник не живёт в системе на дату выезда"),
    "inactive_employee": _("Сотрудник деактивирован"),
}

FIELD_LABELS = {
    "full_name": _("ФИО"),
    "sex": _("пол"),
    "department": _("подразделение"),
    "position": _("должность"),
    "shift": _("смена"),
    "camp": _("лагерь"),
    "tab_number": _("таб. №"),
    "date_from": _("дата заезда"),
    "date_to": _("дата выезда"),
}


class _SafeDict(dict):
    def __missing__(self, key):
        return "?"


def render(code: str, params: dict | None = None) -> str:
    template = MESSAGES.get(code)
    if template is None:
        return code
    shown = {}
    for k, v in (params or {}).items():
        if k in ("fields", "columns") and isinstance(v, (list, tuple)):
            shown[k] = ", ".join(str(FIELD_LABELS.get(x, x)) for x in v)
        elif isinstance(v, (list, tuple)):
            shown[k] = ", ".join(str(x) for x in v)
        else:
            shown[k] = v
    try:
        return str(template) % _SafeDict(shown)
    except (TypeError, ValueError, KeyError):
        return str(template)


def item(code: str, field: str = "", rule_code: str = "", **params) -> dict:
    data = {"code": code, "field": field, "params": params, "text": render(code, params)}
    if rule_code:
        data["rule_code"] = rule_code
    return data


def localize(items):
    out = []
    for it in items or []:
        it = dict(it)
        it["text"] = render(it.get("code", ""), it.get("params") or {})
        out.append(it)
    return out
