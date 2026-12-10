"""Translatable texts for housing reasons, violations and warnings.

Every message has a machine `code` and `params`; the text is rendered on demand in the active language
(ru is the default language, so msgids are Russian). The frontend may also render by `code` itself.
"""

from datetime import date

from django.utils.translation import gettext_lazy as _

MESSAGES = {
    # Reasons for a proposal / stay
    "own_bed": _("Своя закреплённая койка %(bed)s (H3)"),
    "best_score": _("Лучший балл %(score)s среди %(candidates)s допустимых коек"),
    "manual": _("Назначено вручную"),
    "moved": _("Переселение"),
    "guest_assign": _("Гость: назначено комендантом"),
    "guest_group": _("Гость: группа %(organization)s размещена рядом"),
    "initial_state": _("Исходное заселение"),
    # Pending decision reasons
    "own_bed_busy": _("Своя койка %(bed)s занята до %(until)s"),
    "own_bed_rule": _("Своя койка %(bed)s недоступна: %(rule_text)s"),
    "no_beds_female": _("Нет свободных женских коек на %(dates)s"),
    "no_beds_male": _("Нет свободных коек вне женского этажа на %(dates)s"),
    "no_beds_camp": _("Нет коек в лагере сотрудника на %(dates)s"),
    "no_beds_free": _("Нет свободных коек на %(dates)s"),
    "no_beds_shift": _("Нет комнат своей смены со свободными местами на %(dates)s"),
    "no_beds_repair": _("Все подходящие комнаты на ремонте на %(dates)s"),
    "no_beds_capacity": _("Все подходящие комнаты заполнены на %(dates)s"),
    "no_beds_rule": _("Нет коек, проходящих правило %(rule)s, на %(dates)s"),
    "no_beds_total": _("Нет ни одной койки в лагере"),
    "already_housed_conflict": _("У человека уже есть проживание, пересекающееся с %(dates)s"),
    "cancelled_proposal": _("Предложение отменено комендантом"),
    "room_repair": _("Комната %(room)s переведена в ремонт"),
    "guest_shortage": _("Гостям не хватает коек на %(date)s: %(missing)s"),
    "guest_shortage_female": _("Не хватает %(missing)s женских коек на %(date)s"),
    # Hard rule violations
    "H1": _("Койка в другом лагере: сотрудник работает в другом лагере"),
    "H2": _("В комнате %(room)s живут люди другой смены (%(other_shift)s) на эти даты"),
    "H2_reserved": _("Комната %(room)s закреплена за сменой %(other_shift)s"),
    "H3": _("У сотрудника есть своя свободная койка %(bed)s"),
    "H4_female": _("Женщин можно селить только на женский этаж"),
    "H4_male": _("Мужчин нельзя селить на женский этаж"),
    "H5": _("Комната %(room)s на ремонте"),
    "H5_bed": _("Койка %(bed)s на ремонте или сломана"),
    "bed_repair": _("Койка %(bed)s выведена из работы (ремонт или поломка)"),
    "H7": _("Койка %(bed)s занята с %(date_from)s по %(date_to)s"),
    "H8": _("В комнате %(room)s нет свободных мест: занято %(occupied)s из %(capacity)s"),
    # Soft rules
    "S1": _("Корпус соответствует подразделению"),
    "S1_miss": _("Корпус не соответствует подразделению (подходит: %(buildings)s)"),
    "S2": _("В комнате та же вахтовая группа"),
    "S2_miss": _("В комнате другая вахтовая группа"),
    "S3": _("Одноместная комната для рабочего"),
    "S4": _("В комнате то же подразделение"),
    "S4_miss": _("В комнате другое подразделение"),
    "S5": _("Комната уже начата: жильцов %(occupants)s"),
    "S6": _("Закреплённая койка чужой пары сменщиков"),
}

SHIFT_LABELS = {"DAY": _("дневная"), "NIGHT": _("ночная")}


def fmt_date(d) -> str:
    if isinstance(d, str):
        try:
            d = date.fromisoformat(d)
        except ValueError:
            return d
    return d.strftime("%d.%m.%Y") if d else ""


def fmt_range(date_from, date_to) -> str:
    return f"{fmt_date(date_from)}–{fmt_date(date_to)}"


def _display_params(params: dict) -> dict:
    out = {}
    for key, value in (params or {}).items():
        if isinstance(value, date):
            out[key] = fmt_date(value)
        elif key in ("until", "date_from", "date_to", "date") and isinstance(value, str):
            out[key] = fmt_date(value)
        elif key in ("shift", "other_shift") and value in SHIFT_LABELS:
            out[key] = str(SHIFT_LABELS[value])
        elif isinstance(value, (list, tuple)):
            out[key] = ", ".join(str(v) for v in value)
        else:
            out[key] = value
    return out


class _SafeDict(dict):
    def __missing__(self, key):
        return "?"


def render(code: str, params: dict | None = None) -> str:
    """Render the message for `code` in the active language. Unknown codes are returned as is."""
    template = MESSAGES.get(code)
    if template is None:
        return code
    try:
        return str(template) % _SafeDict(_display_params(params or {}))
    except (TypeError, ValueError, KeyError):
        return str(template)


def as_reason(code: str, params: dict | None = None, **extra) -> dict:
    """Reason JSON stored in Stay.reason / PendingDecision.reason (text in the language active at creation)."""
    params = {k: (v.isoformat() if isinstance(v, date) else v) for k, v in (params or {}).items()}
    data = {"code": code, "text": render(code, params), "params": params}
    data.update(extra)
    return data


def localize_reason(reason: dict | None) -> dict:
    """Re-render a stored reason in the current request language."""
    if not reason:
        return {}
    data = dict(reason)
    code = data.get("code")
    if code in MESSAGES:
        data["text"] = render(code, data.get("params") or {})
    return data
