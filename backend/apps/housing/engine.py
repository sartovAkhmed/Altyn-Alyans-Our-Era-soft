"""Allocation engine (RULES 1.2-1.4). Pure functions: no database access.

Input: people with requested dates, beds, existing stays, soft-rule configuration and the S1 mapping.
Output: proposals (bed + score + reason + rules applied) and undecided people with a reason (H6).

All dates are half-open intervals [date_from, date_to). The result is deterministic:
the same input always gives the same output.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date

from .messages import fmt_range, render

HARD_RULES = ("H1", "H2", "H3", "H4", "H5", "H7", "H8")
SOFT_RULES = ("S1", "S2", "S3", "S4", "S5", "S6")
DEFAULT_WEIGHTS = {"S1": 40, "S2": 20, "S3": -50, "S4": 15, "S5": 10, "S6": -30}

DAY, NIGHT = "DAY", "NIGHT"
ITR, WORKER = "ITR", "WORKER"
FEMALE, MALE = "F", "M"


# ---------------------------------------------------------------------------
# Input / output structures
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class PersonIn:
    key: str  # "employee:12" | "guest:5" - unique within a run
    kind: str  # employee | guest
    id: int
    sex: str
    camp_id: int | None  # employee camp; guest camp chosen by the commandant (None = any)
    tab_number: str = ""
    shift: str | None = None  # guests have no shift
    category: str = ""  # ITR | WORKER | "" (guest)
    department_id: int | None = None
    rotation_letter: str = ""
    own_bed_ids: tuple[int, ...] = ()  # beds where the employee is one of the shift partners (H3)
    is_newcomer: bool = False
    organization: str = ""
    name: str = ""


@dataclass(frozen=True)
class BedIn:
    id: int
    code: str
    room_id: int
    room_code: str
    room_capacity: int
    room_active: bool  # room and the bed itself are in service (H5)
    floor_id: int
    floor_is_female: bool
    building_id: int
    building_code: str
    camp_id: int
    partner_ids: tuple[int, ...] = ()  # employee ids of the assigned shift pair
    partner_shifts: tuple[str, ...] = ()
    bed_active: bool = True  # H5 for a single bed (repair / broken)

    @property
    def is_assigned(self) -> bool:
        return bool(self.partner_ids)


@dataclass(frozen=True)
class StayIn:
    id: int | None
    bed_id: int
    person_key: str
    date_from: date
    date_to: date
    shift: str | None = None
    department_id: int | None = None
    rotation_letter: str = ""
    kind: str = "employee"
    status: str = "confirmed"


@dataclass(frozen=True)
class RuleCfg:
    code: str
    enabled: bool = True
    is_hard: bool = False
    weight: int = 0
    params: dict = field(default_factory=dict)


@dataclass(frozen=True)
class BuildingRuleIn:
    """S1 mapping row: matches a person if every non-empty field matches."""

    building_id: int
    department_id: int | None = None
    category: str = ""
    shift: str = ""
    sex: str = ""
    is_guest: bool = False

    def matches(self, person: PersonIn) -> bool:
        if self.is_guest != (person.kind == "guest"):
            return False
        if self.department_id is not None and self.department_id != person.department_id:
            return False
        if self.category and self.category != person.category:
            return False
        if self.shift and self.shift != person.shift:
            return False
        return not (self.sex and self.sex != person.sex)


@dataclass(frozen=True)
class Request:
    person: PersonIn
    date_from: date
    date_to: date


@dataclass
class Msg:
    rule_code: str
    code: str
    params: dict = field(default_factory=dict)
    points: int = 0

    @property
    def text(self) -> str:
        return render(self.code, self.params)

    def as_dict(self) -> dict:
        return {"rule_code": self.rule_code, "code": self.code, "text": self.text, "params": _jsonable(self.params),
                "points": self.points}


@dataclass
class CheckResult:
    bed: BedIn
    violations: list[Msg] = field(default_factory=list)
    warnings: list[Msg] = field(default_factory=list)
    score: int = 0
    rules_applied: list[dict] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.violations

    def as_dict(self) -> dict:
        return {
            "bed_id": self.bed.id,
            "bed_code": self.bed.code,
            "ok": self.ok,
            "score": self.score,
            "violations": [v.as_dict() for v in self.violations],
            "warnings": [w.as_dict() for w in self.warnings],
            "rules_applied": self.rules_applied,
        }


@dataclass
class Proposal:
    person: PersonIn
    bed: BedIn
    date_from: date
    date_to: date
    score: int
    reason_code: str
    reason_params: dict
    rules_applied: list[dict]
    warnings: list[Msg]

    @property
    def is_own_bed(self) -> bool:
        return self.reason_code == "own_bed"

    @property
    def contested(self) -> bool:
        return bool(self.warnings)


@dataclass
class Undecided:
    person: PersonIn
    date_from: date
    date_to: date
    kind: str  # own_bed_busy | newcomer | no_bed
    rule_code: str
    reason_code: str
    reason_params: dict
    cut_counts: dict = field(default_factory=dict)


@dataclass
class AllocationResult:
    proposals: list[Proposal] = field(default_factory=list)
    undecided: list[Undecided] = field(default_factory=list)


def _jsonable(value):
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, dict):
        return {k: _jsonable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_jsonable(v) for v in value]
    return value


def overlaps(a_from: date, a_to: date, b_from: date, b_to: date) -> bool:
    return a_from < b_to and b_from < a_to


# ---------------------------------------------------------------------------
# Context: indexes over beds and stays; grows with proposals made within a run
# ---------------------------------------------------------------------------
class Context:
    def __init__(self, beds, stays=(), rules=None, building_rules=()):
        self.beds: dict[int, BedIn] = {b.id: b for b in beds}
        self.rules: dict[str, RuleCfg] = {}
        for code in SOFT_RULES:
            self.rules[code] = RuleCfg(code=code, weight=DEFAULT_WEIGHTS[code])
        for cfg in rules or ():
            self.rules[cfg.code] = cfg
        self.building_rules = list(building_rules)
        self.beds_by_room: dict[int, list[BedIn]] = defaultdict(list)
        self.room_bed_count: dict[int, int] = defaultdict(int)
        for b in sorted(self.beds.values(), key=lambda x: x.code):
            self.beds_by_room[b.room_id].append(b)
        self.stays_by_bed: dict[int, list[StayIn]] = defaultdict(list)
        self.stays_by_room: dict[int, list[StayIn]] = defaultdict(list)
        self.stays_by_person: dict[str, list[StayIn]] = defaultdict(list)
        self._stay_ids: set[int] = set()
        for s in stays:
            self.add_stay(s)
        self.building_codes = {b.building_id: b.building_code for b in self.beds.values()}
        self.buildings_by_camp: dict[int, set[int]] = defaultdict(set)
        for b in self.beds.values():
            self.buildings_by_camp[b.camp_id].add(b.building_id)

    def add_stay(self, stay: StayIn):
        if stay.id is not None:
            if stay.id in self._stay_ids:
                return
            self._stay_ids.add(stay.id)
        bed = self.beds.get(stay.bed_id)
        self.stays_by_person[stay.person_key].append(stay)
        self.stays_by_bed[stay.bed_id].append(stay)
        if bed is not None:
            self.stays_by_room[bed.room_id].append(stay)

    def sorted_beds(self):
        return sorted(self.beds.values(), key=lambda b: b.code)

    def matching_buildings(self, person: PersonIn) -> set[int]:
        return {r.building_id for r in self.building_rules if r.matches(person)}


# ---------------------------------------------------------------------------
# Rule check for one bed
# ---------------------------------------------------------------------------
def _room_overlapping(ctx: Context, room_id: int, person: PersonIn, date_from, date_to, ignore: frozenset):
    return [
        s for s in ctx.stays_by_room.get(room_id, ())
        if s.id not in ignore and s.person_key != person.key and overlaps(s.date_from, s.date_to, date_from, date_to)
    ]


def _max_concurrent(stays, date_from, date_to) -> int:
    events = []
    for s in stays:
        events.append((max(s.date_from, date_from), 1))
        events.append((min(s.date_to, date_to), -1))
    events.sort(key=lambda e: (e[0], e[1]))  # departures (-1) before arrivals on the same day
    cur = best = 0
    for _, delta in events:
        cur += delta
        best = max(best, cur)
    return best


def _own_free_bed(person: PersonIn, date_from, date_to, ctx: Context, ignore: frozenset) -> BedIn | None:
    for bed_id in sorted(person.own_bed_ids, key=lambda i: ctx.beds[i].code if i in ctx.beds else ""):
        bed = ctx.beds.get(bed_id)
        if bed is None or not bed.room_active or not bed.bed_active:
            continue
        busy = any(
            s.id not in ignore and s.person_key != person.key and overlaps(s.date_from, s.date_to, date_from, date_to)
            for s in ctx.stays_by_bed.get(bed_id, ())
        )
        if not busy:
            return bed
    return None


def check_bed(person: PersonIn, bed: BedIn, date_from: date, date_to: date, ctx: Context,
              ignore_stay_ids=(), check_h3: bool = True):
    """Check one bed for one person. Returns CheckResult (violations, warnings, score, rules_applied)."""
    ignore = frozenset(i for i in ignore_stay_ids if i is not None)
    res = CheckResult(bed=bed)
    v = res.violations

    # H1: own camp (guests: camp chosen by the commandant, None = not chosen yet)
    if person.camp_id is not None and bed.camp_id != person.camp_id:
        v.append(Msg("H1", "H1", {"bed": bed.code}))
    # H4: women only on the female floor, men never
    if person.sex == FEMALE and not bed.floor_is_female:
        v.append(Msg("H4", "H4_female", {"bed": bed.code}))
    elif person.sex != FEMALE and bed.floor_is_female:
        v.append(Msg("H4", "H4_male", {"bed": bed.code}))
    # H5: room or the bed itself under repair / broken
    if not bed.room_active:
        v.append(Msg("H5", "H5", {"room": bed.room_code}))
    elif not bed.bed_active:
        v.append(Msg("H5", "H5_bed", {"bed": bed.code}))
    # H7: no overlapping stays on the bed
    for s in ctx.stays_by_bed.get(bed.id, ()):
        if s.id in ignore or s.person_key == person.key:
            continue
        if overlaps(s.date_from, s.date_to, date_from, date_to):
            v.append(Msg("H7", "H7", {"bed": bed.code, "date_from": s.date_from, "date_to": s.date_to}))
            break
    # H7 for the person: nobody lives on two beds at once
    for s in ctx.stays_by_person.get(person.key, ()):
        if s.id not in ignore and overlaps(s.date_from, s.date_to, date_from, date_to):
            v.append(Msg("H7", "already_housed_conflict", {"dates": fmt_range(s.date_from, s.date_to)}))
            break
    room_stays = _room_overlapping(ctx, bed.room_id, person, date_from, date_to, ignore)
    # H2: day and night shifts never share a room at the same time
    if person.shift:
        other = sorted({s.shift for s in room_stays if s.shift and s.shift != person.shift})
        if other:
            v.append(Msg("H2", "H2", {"room": bed.room_code, "other_shift": other[0]}))
        elif not (person.kind == "employee" and person.id in bed.partner_ids):
            # Room reserved by assigned shift pairs of another shift: a stranger would block their return.
            reserved = sorted({
                sh for b in ctx.beds_by_room.get(bed.room_id, ()) for sh in b.partner_shifts if sh and sh != person.shift
            })
            if reserved:
                v.append(Msg("H2", "H2_reserved", {"room": bed.room_code, "other_shift": reserved[0]}))
    # H8: room capacity on every date
    occupied = _max_concurrent([s for s in room_stays if s.bed_id != bed.id], date_from, date_to)
    if occupied + 1 > bed.room_capacity:
        v.append(Msg("H8", "H8", {"room": bed.room_code, "occupied": occupied, "capacity": bed.room_capacity}))
    # H3: an employee with a free own bed gets exactly it
    if check_h3 and person.kind == "employee" and person.own_bed_ids and bed.id not in person.own_bed_ids:
        own = _own_free_bed(person, date_from, date_to, ctx, ignore)
        if own is not None:
            v.append(Msg("H3", "H3", {"bed": own.code}))

    _score_soft(person, bed, room_stays, ctx, res)
    return res


def applied(code: str, points: int, msg_code: str, params=None) -> dict:
    params = _jsonable(params or {})
    return {"code": code, "points": points, "text": render(msg_code, params), "msg_code": msg_code, "params": params}


def _soft(ctx: Context, res: CheckResult, code: str, passed: bool | None, msg_code: str, params=None, points=None):
    """Apply one soft rule. passed=None: rule not applicable. Returns nothing; mutates res."""
    cfg = ctx.rules.get(code)
    if cfg is None or not cfg.enabled or passed is None:
        return
    weight = cfg.weight if points is None else points
    if passed:
        if weight:
            res.score += weight
            res.rules_applied.append(applied(code, weight, msg_code, params))
        return
    # failed
    msg = Msg(code, msg_code, params or {}, points=0)
    if cfg.is_hard:
        res.violations.append(msg)
    else:
        res.warnings.append(msg)


def _soft_penalty(ctx: Context, res: CheckResult, code: str, applies: bool, msg_code: str, params=None):
    """Penalty-style soft rules (S3, S6): weight is added when the condition applies."""
    cfg = ctx.rules.get(code)
    if cfg is None or not cfg.enabled or not applies:
        return
    msg = Msg(code, msg_code, params or {}, points=cfg.weight)
    if cfg.is_hard:
        res.violations.append(msg)
        return
    res.score += cfg.weight
    res.rules_applied.append(applied(code, cfg.weight, msg_code, params))
    res.warnings.append(msg)


def _score_soft(person: PersonIn, bed: BedIn, room_stays, ctx: Context, res: CheckResult):
    # S1: building matches department (Appendix 1 mapping)
    matching = ctx.matching_buildings(person)
    camp_buildings = ctx.buildings_by_camp.get(bed.camp_id, set())
    relevant = matching & camp_buildings
    if relevant:
        names = sorted(ctx.building_codes.get(b, "") for b in relevant)
        _soft(ctx, res, "S1", bed.building_id in relevant, "S1" if bed.building_id in relevant else "S1_miss",
              {"buildings": names})
    occupants = {s.person_key: s for s in room_stays}.values()
    employees = [s for s in occupants if s.kind == "employee"]
    # S2: one rotation group letter per room
    if person.rotation_letter and employees:
        letters = {s.rotation_letter for s in employees if s.rotation_letter}
        if letters:
            same = letters == {person.rotation_letter}
            _soft(ctx, res, "S2", same, "S2" if same else "S2_miss")
    # S3: single rooms only for ITR
    _soft_penalty(ctx, res, "S3", person.kind == "employee" and person.category != ITR and bed.room_capacity == 1, "S3")
    # S4: same department in the room
    if person.department_id is not None and employees:
        deps = {s.department_id for s in employees if s.department_id is not None}
        if deps:
            same = deps == {person.department_id}
            _soft(ctx, res, "S4", same, "S4" if same else "S4_miss")
    # S5: density - fill started rooms (+weight per occupant)
    count = len(list(occupants))
    cfg = ctx.rules.get("S5")
    if count and cfg and cfg.enabled and cfg.weight:
        pts = cfg.weight * count
        res.score += pts
        res.rules_applied.append(applied("S5", pts, "S5", {"occupants": count}))
    # S6: assigned beds of another pair - last resort
    is_foreign_pair_bed = bed.is_assigned and not (person.kind == "employee" and person.id in bed.partner_ids)
    _soft_penalty(ctx, res, "S6", is_foreign_pair_bed, "S6")


# ---------------------------------------------------------------------------
# Allocation
# ---------------------------------------------------------------------------
def _natural_tab(tab: str):
    tab = tab or ""
    return (0, int(tab), tab) if tab.isdigit() else (1, 0, tab)


def newcomer_order_key(req: Request):
    """Women first (fewer beds), then ITR, then others; by tab number inside each group."""
    p = req.person
    group = 0 if p.sex == FEMALE else (1 if p.category == ITR else 2)
    return (group, _natural_tab(p.tab_number), req.date_from, p.key)


def _stay_from(person: PersonIn, bed_id: int, date_from, date_to) -> StayIn:
    return StayIn(
        id=None, bed_id=bed_id, person_key=person.key, date_from=date_from, date_to=date_to, shift=person.shift,
        department_id=person.department_id, rotation_letter=person.rotation_letter, kind=person.kind, status="proposed",
    )


H6_PRIORITY = ("H1", "H4", "H5", "H2", "H7", "H8", "H3", "S1", "S2", "S3", "S4", "S6")


def _no_candidates_reason(person: PersonIn, date_from, date_to, results: list[CheckResult]):
    """H6: name the rule that cut the most beds."""
    if not results:
        return "H6", "no_beds_total", {}, {}
    counts: dict[str, int] = defaultdict(int)
    for r in results:
        for code in {m.rule_code for m in r.violations}:
            counts[code] += 1
    # H1 is excluded when the person has a camp: beds of other camps are not candidates in the first place.
    ranked = sorted(counts.items(), key=lambda kv: (-kv[1], H6_PRIORITY.index(kv[0]) if kv[0] in H6_PRIORITY else 99))
    top = ranked[0][0] if ranked else "H7"
    dates = fmt_range(date_from, date_to)
    code = {
        "H1": "no_beds_camp", "H2": "no_beds_shift", "H5": "no_beds_repair", "H7": "no_beds_free", "H8": "no_beds_capacity",
    }.get(top)
    if top == "H4":
        code = "no_beds_female" if person.sex == FEMALE else "no_beds_male"
    if code is None:
        code = "no_beds_rule"
    return top, code, {"dates": dates, "rule": top}, dict(counts)


def best_candidate(person: PersonIn, date_from, date_to, ctx: Context, beds=None):
    """Evaluate beds and pick the best one: max score, tie -> smaller bed code."""
    pool = beds if beds is not None else [
        b for b in ctx.sorted_beds() if person.camp_id is None or b.camp_id == person.camp_id
    ]
    results = [check_bed(person, b, date_from, date_to, ctx) for b in pool]
    ok = [r for r in results if r.ok]
    if not ok:
        return None, results
    best = min(ok, key=lambda r: (-r.score, r.bed.code))
    return best, results


def allocate(requests, ctx: Context) -> AllocationResult:
    """Allocate beds for `requests` (list of Request). Mutates ctx with the proposed stays (same-run awareness)."""
    result = AllocationResult()
    with_own = [r for r in requests if r.person.kind == "employee" and r.person.own_bed_ids]
    others = [r for r in requests if not (r.person.kind == "employee" and r.person.own_bed_ids)]

    # Step 4: employees with an assigned bed (H3) - own bed checked by H2, H4, H5, H7 (+H1, H8).
    for req in sorted(with_own, key=lambda r: (r.date_from, _natural_tab(r.person.tab_number), r.person.key)):
        p = req.person
        own_beds = sorted((ctx.beds[i] for i in p.own_bed_ids if i in ctx.beds), key=lambda b: b.code)
        chosen = None
        first_fail = None
        for bed in own_beds:
            res = check_bed(p, bed, req.date_from, req.date_to, ctx, check_h3=False)
            if res.ok:
                chosen = res
                break
            if first_fail is None:
                first_fail = res
        if chosen is not None:
            result.proposals.append(Proposal(
                person=p, bed=chosen.bed, date_from=req.date_from, date_to=req.date_to, score=chosen.score,
                reason_code="own_bed", reason_params={"bed": chosen.bed.code},
                rules_applied=[applied("H3", 0, "own_bed", {"bed": chosen.bed.code})]
                + chosen.rules_applied,
                warnings=[],
            ))
            ctx.add_stay(_stay_from(p, chosen.bed.id, req.date_from, req.date_to))
            continue
        if first_fail is None:  # own bed not in context (other camp / deleted) -> treat as without bed
            others.append(req)
            continue
        h7 = next((m for m in first_fail.violations if m.rule_code == "H7"), None)
        if h7 is not None:
            result.undecided.append(Undecided(
                person=p, date_from=req.date_from, date_to=req.date_to, kind="own_bed_busy", rule_code="H3",
                reason_code="own_bed_busy", reason_params={"bed": first_fail.bed.code, "until": h7.params["date_to"]},
            ))
        else:
            m = first_fail.violations[0]
            result.undecided.append(Undecided(
                person=p, date_from=req.date_from, date_to=req.date_to, kind="own_bed_busy", rule_code=m.rule_code,
                reason_code="own_bed_rule",
                reason_params={"bed": first_fail.bed.code, "rule": m.rule_code, "rule_text": m.text},
            ))

    # Step 5-6: newcomers and employees without a bed; guests (if any) go last in the same order.
    for req in sorted(others, key=newcomer_order_key):
        p = req.person
        best, results = best_candidate(p, req.date_from, req.date_to, ctx)
        if best is None:
            rule, code, params, counts = _no_candidates_reason(p, req.date_from, req.date_to, results)
            result.undecided.append(Undecided(
                person=p, date_from=req.date_from, date_to=req.date_to,
                kind="newcomer" if p.is_newcomer else "no_bed", rule_code="H6",
                reason_code=code, reason_params={**params, "cut_by": rule}, cut_counts=counts,
            ))
            continue
        candidates = sum(1 for r in results if r.ok)
        result.proposals.append(Proposal(
            person=p, bed=best.bed, date_from=req.date_from, date_to=req.date_to, score=best.score,
            reason_code="best_score", reason_params={"score": best.score, "candidates": candidates},
            rules_applied=best.rules_applied, warnings=best.warnings,
        ))
        ctx.add_stay(_stay_from(p, best.bed.id, req.date_from, req.date_to))
    return result
