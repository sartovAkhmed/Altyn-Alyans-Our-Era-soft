"""Pure engine tests (no database): hard rules H1-H8, soft rules S1-S6, determinism."""

from datetime import date

from apps.housing import engine as eng

D1, D2, D3, D4 = date(2026, 12, 12), date(2026, 12, 20), date(2026, 12, 27), date(2027, 1, 5)
CAMP_A, CAMP_B = 1, 2


def bed(id, room_id, code, capacity=2, camp=CAMP_A, female=False, active=True, building=10, partners=(), shifts=()):
    return eng.BedIn(
        id=id, code=code, room_id=room_id, room_code=code.rsplit("-", 1)[0], room_capacity=capacity, room_active=active,
        floor_id=room_id * 10, floor_is_female=female, building_id=building, building_code=f"B{building}", camp_id=camp,
        partner_ids=tuple(partners), partner_shifts=tuple(shifts),
    )


def person(id, sex="M", camp=CAMP_A, shift="DAY", category="WORKER", dep=1, letter="А", own=(), tab=None, kind="employee"):
    return eng.PersonIn(
        key=f"{kind}:{id}", kind=kind, id=id, sex=sex, camp_id=camp, tab_number=tab or str(1000 + id),
        shift=shift if kind == "employee" else None, category=category if kind == "employee" else "",
        department_id=dep if kind == "employee" else None, rotation_letter=letter if kind == "employee" else "",
        own_bed_ids=tuple(own), is_newcomer=not own,
    )


def stay(id, bed_id, who, d_from=D1, d_to=D3, shift="DAY", dep=1, letter="А", kind="employee"):
    return eng.StayIn(id=id, bed_id=bed_id, person_key=f"{kind}:{who}", date_from=d_from, date_to=d_to,
                      shift=shift if kind == "employee" else None, department_id=dep, rotation_letter=letter, kind=kind)


def codes(res):
    return {m.rule_code for m in res.violations}


def ctx(beds, stays=(), rules=(), brules=()):
    return eng.Context(beds=beds, stays=stays, rules=rules, building_rules=brules)


# --------------------------------------------------------------------------- hard rules
def test_h1_bed_in_other_camp_rejected():
    b = bed(1, 1, "X-101-1", camp=CAMP_B)
    assert "H1" in codes(eng.check_bed(person(1), b, D1, D3, ctx([b])))


def test_h1_guest_without_camp_not_restricted():
    b = bed(1, 1, "X-101-1", camp=CAMP_B)
    g = person(1, camp=None, kind="guest")
    assert "H1" not in codes(eng.check_bed(g, b, D1, D3, ctx([b])))


def test_h2_day_and_night_not_in_one_room_on_overlapping_dates():
    b1, b2 = bed(1, 1, "X-101-1"), bed(2, 1, "X-101-2")
    c = ctx([b1, b2], [stay(100, 1, 50, shift="NIGHT")])
    assert "H2" in codes(eng.check_bed(person(1, shift="DAY"), b2, D1, D2, c))


def test_h2_is_date_aware_different_periods_allowed():
    b1, b2 = bed(1, 1, "X-101-1"), bed(2, 1, "X-101-2")
    c = ctx([b1, b2], [stay(100, 1, 50, d_from=D1, d_to=D2, shift="NIGHT")])
    assert "H2" not in codes(eng.check_bed(person(1, shift="DAY"), b2, D2, D3, c))


def test_h2_room_reserved_by_pairs_of_other_shift():
    b1 = bed(1, 1, "X-101-1", partners=(70, 71), shifts=("NIGHT", "NIGHT"))
    b2 = bed(2, 1, "X-101-2")
    res = eng.check_bed(person(1, shift="DAY"), b2, D1, D2, ctx([b1, b2]))
    assert any(m.code == "H2_reserved" for m in res.violations)


def test_h2_proposals_within_same_run_are_seen():
    b1, b2 = bed(1, 1, "X-101-1"), bed(2, 1, "X-101-2")
    c = ctx([b1, b2])
    reqs = [eng.Request(person(1, shift="NIGHT", tab="1"), D1, D3), eng.Request(person(2, shift="DAY", tab="2"), D1, D3)]
    res = eng.allocate(reqs, c)
    assert len(res.proposals) == 1 and len(res.undecided) == 1
    assert res.undecided[0].reason_code == "no_beds_shift"


def test_h3_own_bed_assigned_when_free():
    own = bed(1, 1, "X-101-1", partners=(1, 2), shifts=("DAY", "DAY"))
    other = bed(2, 2, "X-102-1")
    res = eng.allocate([eng.Request(person(1, own=(1,)), D1, D3)], ctx([own, other]))
    assert res.proposals[0].bed.id == 1 and res.proposals[0].reason_code == "own_bed"


def test_h3_own_bed_busy_goes_to_pending_with_date():
    own = bed(1, 1, "X-101-1", partners=(1, 2), shifts=("DAY", "DAY"))
    c = ctx([own, bed(2, 2, "X-102-1")], [stay(100, 1, 2, d_from=D1, d_to=D2)])
    res = eng.allocate([eng.Request(person(1, own=(1,)), D1, D3)], c)
    assert not res.proposals
    u = res.undecided[0]
    assert u.kind == "own_bed_busy" and u.rule_code == "H3" and u.reason_params["until"] == D2


def test_h3_manual_other_bed_rejected_when_own_free():
    own = bed(1, 1, "X-101-1", partners=(1, 2), shifts=("DAY", "DAY"))
    other = bed(2, 2, "X-102-1")
    assert "H3" in codes(eng.check_bed(person(1, own=(1,)), other, D1, D3, ctx([own, other])))


def test_h4_women_only_on_female_floor():
    fem, male = bed(1, 1, "F-201-1", female=True), bed(2, 2, "M-101-1")
    c = ctx([fem, male])
    assert "H4" in codes(eng.check_bed(person(1, sex="F"), male, D1, D3, c))
    assert "H4" not in codes(eng.check_bed(person(1, sex="F"), fem, D1, D3, c))
    assert "H4" in codes(eng.check_bed(person(2, sex="M"), fem, D1, D3, c))


def test_h5_room_under_repair_rejected():
    b = bed(1, 1, "X-101-1", active=False)
    assert "H5" in codes(eng.check_bed(person(1), b, D1, D3, ctx([b])))


def test_h6_no_candidates_names_rule_female():
    c = ctx([bed(1, 1, "M-101-1"), bed(2, 2, "M-102-1")])
    res = eng.allocate([eng.Request(person(1, sex="F"), D1, D2)], c)
    u = res.undecided[0]
    assert u.rule_code == "H6" and u.reason_code == "no_beds_female"
    assert "12.12.2026" in eng.render(u.reason_code, u.reason_params)


def test_h7_overlap_rejected_and_checkout_day_free():
    b = bed(1, 1, "X-101-1")
    c = ctx([b], [stay(100, 1, 50, d_from=D1, d_to=D2)])
    assert "H7" in codes(eng.check_bed(person(1), b, D1, D3, c))
    assert "H7" not in codes(eng.check_bed(person(1), b, D2, D3, c))


def test_h7_person_cannot_live_on_two_beds():
    b1, b2 = bed(1, 1, "X-101-1"), bed(2, 2, "X-102-1")
    c = ctx([b1, b2], [stay(100, 1, 1, d_from=D1, d_to=D2)])
    assert "H7" in codes(eng.check_bed(person(1), b2, D1, D3, c))


def test_h8_room_capacity_on_any_date():
    # room capacity 1 with 2 beds (data error) -> second person rejected while first lives there
    b1, b2 = bed(1, 1, "X-101-1", capacity=1), bed(2, 1, "X-101-2", capacity=1)
    c = ctx([b1, b2], [stay(100, 1, 50, d_from=D1, d_to=D2)])
    assert "H8" in codes(eng.check_bed(person(1), b2, D1, D3, c))
    assert "H8" not in codes(eng.check_bed(person(1), b2, D2, D3, c))


# --------------------------------------------------------------------------- soft rules
def _best(res_list):
    return min(res_list, key=lambda r: (-r.score, r.bed.code))


def test_s1_building_matching_department_preferred():
    b_match = bed(1, 1, "Z-101-1", building=10)
    b_other = bed(2, 2, "A-101-1", building=20)
    brules = [eng.BuildingRuleIn(building_id=10, department_id=7)]
    best, _ = eng.best_candidate(person(1, dep=7), D1, D3, ctx([b_match, b_other], brules=brules))
    assert best.bed.id == 1
    assert any(r["code"] == "S1" and r["points"] == 40 for r in best.rules_applied)


def test_s1_guest_building_via_is_guest():
    g_b, e_b = bed(1, 1, "Z-101-1", building=10), bed(2, 2, "A-101-1", building=20)
    brules = [eng.BuildingRuleIn(building_id=10, is_guest=True)]
    best, _ = eng.best_candidate(person(1, camp=CAMP_A, kind="guest"), D1, D3, ctx([g_b, e_b], brules=brules))
    assert best.bed.id == 1


def test_s1_hard_mode_blocks_other_buildings():
    b_match, b_other = bed(1, 1, "Z-101-1", building=10), bed(2, 2, "A-101-1", building=20)
    brules = [eng.BuildingRuleIn(building_id=10, department_id=7)]
    rules = [eng.RuleCfg("S1", enabled=True, is_hard=True, weight=40)]
    res = eng.check_bed(person(1, dep=7), b_other, D1, D3, ctx([b_match, b_other], rules=rules, brules=brules))
    assert "S1" in codes(res)


def test_s2_same_rotation_group_in_room():
    r1 = [bed(1, 1, "A-101-1", capacity=2), bed(2, 1, "A-101-2", capacity=2)]
    r2 = [bed(3, 2, "B-101-1", capacity=2), bed(4, 2, "B-101-2", capacity=2)]
    stays = [stay(100, 1, 50, letter="Б"), stay(101, 3, 51, letter="А")]
    best, _ = eng.best_candidate(person(1, letter="А"), D1, D3, ctx(r1 + r2, stays))
    assert best.bed.id == 4


def test_s3_single_room_penalty_for_workers():
    single, double = bed(1, 1, "A-101-1", capacity=1), bed(2, 2, "B-101-1", capacity=2)
    c = ctx([single, double])
    best, _ = eng.best_candidate(person(1, category="WORKER"), D1, D3, c)
    assert best.bed.id == 2
    res = eng.check_bed(person(1, category="WORKER"), single, D1, D3, c)
    assert any(w.rule_code == "S3" for w in res.warnings) and res.score == -50
    assert eng.check_bed(person(2, category="ITR"), single, D1, D3, c).score == 0


def test_s4_same_department_in_room():
    r1 = [bed(1, 1, "A-101-1"), bed(2, 1, "A-101-2")]
    r2 = [bed(3, 2, "B-101-1"), bed(4, 2, "B-101-2")]
    stays = [stay(100, 1, 50, dep=2, letter=""), stay(101, 3, 51, dep=1, letter="")]
    best, _ = eng.best_candidate(person(1, dep=1, letter=""), D1, D3, ctx(r1 + r2, stays))
    assert best.bed.id == 4


def test_s5_density_prefers_started_room():
    r1 = [bed(1, 1, "A-101-1", capacity=3), bed(2, 1, "A-101-2", capacity=3)]
    r2 = [bed(3, 2, "B-101-1", capacity=3), bed(4, 2, "B-101-2", capacity=3)]
    rules = [eng.RuleCfg("S2", enabled=False), eng.RuleCfg("S4", enabled=False)]
    stays = [stay(100, 3, 50)]
    best, _ = eng.best_candidate(person(1), D1, D3, ctx(r1 + r2, stays, rules=rules))
    assert best.bed.id == 4  # room B started, although A has a smaller code


def test_s6_foreign_pair_bed_used_last():
    pair = bed(1, 1, "A-101-1", partners=(80, 81), shifts=("DAY", "DAY"))
    free = bed(2, 2, "B-101-1")
    best, _ = eng.best_candidate(person(1), D1, D3, ctx([pair, free]))
    assert best.bed.id == 2
    res = eng.check_bed(person(1), pair, D1, D3, ctx([pair, free]))
    assert any(w.rule_code == "S6" for w in res.warnings)


def test_s6_disabled_rule_has_no_effect():
    pair = bed(1, 1, "A-101-1", partners=(80, 81), shifts=("DAY", "DAY"))
    free = bed(2, 2, "B-101-1")
    rules = [eng.RuleCfg("S6", enabled=False, weight=-30)]
    best, _ = eng.best_candidate(person(1), D1, D3, ctx([pair, free], rules=rules))
    assert best.bed.id == 1  # tie -> smaller code


# --------------------------------------------------------------------------- order and determinism
def test_newcomer_order_women_then_itr_then_tab():
    reqs = [
        eng.Request(person(3, tab="3"), D1, D3),
        eng.Request(person(2, tab="2", category="ITR"), D1, D3),
        eng.Request(person(4, tab="10"), D1, D3),
        eng.Request(person(1, tab="9", sex="F"), D1, D3),
    ]
    ordered = [r.person.id for r in sorted(reqs, key=eng.newcomer_order_key)]
    assert ordered == [1, 2, 3, 4]


def test_engine_determinism_same_input_same_output():
    beds = [bed(i, (i + 1) // 2, f"A-{100 + (i + 1) // 2}-{i % 2 + 1}", capacity=2) for i in range(1, 21)]
    reqs = [eng.Request(person(i, shift="DAY" if i % 3 else "NIGHT", dep=i % 4, letter="АБ"[i % 2]), D1, D3)
            for i in range(1, 15)]

    def run():
        res = eng.allocate(list(reversed(reqs)), ctx(beds))
        return sorted((p.person.key, p.bed.id) for p in res.proposals), sorted(u.person.key for u in res.undecided)

    assert run() == run()
    first = run()
    assert len(first[0]) + len(first[1]) == len(reqs)
