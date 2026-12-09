"""KEY test: import and apply all shift lists in date order, confirm proposals, then assert no hard rule is broken."""

from collections import defaultdict
from datetime import timedelta
from pathlib import Path

import pytest
from django.conf import settings

from apps.housing.models import Stay, StayStatus
from apps.imports import services as imports
from apps.imports.models import ImportStatus

SHIFT_LISTS = Path(settings.MATERIALS_DIR) / "shift_lists"


def _files():
    return sorted(SHIFT_LISTS.glob("*.xlsx"))


def assert_no_hard_violations():
    stays = list(
        Stay.objects.exclude(status=StayStatus.CANCELLED).select_related(
            "bed__room__floor__building", "employee", "guest_booking"
        )
    )
    by_bed, by_room, by_person = defaultdict(list), defaultdict(list), defaultdict(list)
    for s in stays:
        by_bed[s.bed_id].append(s)
        by_room[s.bed.room_id].append(s)
        by_person[("e", s.employee_id) if s.employee_id else ("g", s.guest_booking_id)].append(s)
        room = s.bed.room
        sex = s.employee.sex if s.employee_id else s.guest_booking.sex
        # H4
        if sex == "F":
            assert room.floor.is_female, f"H4: woman on non-female floor {s.bed.code}"
        else:
            assert not room.floor.is_female, f"H4: man on female floor {s.bed.code}"
        # H5 (stays created by the system; the initial state is data)
        if s.source != "import":
            assert room.status == "active", f"H5: stay in repair room {room.code}"
        # H1
        if s.employee_id:
            assert s.employee.camp_id == room.floor.building.camp_id, f"H1: {s.employee.tab_number} in {s.bed.code}"
    # H7 per bed and per person
    for groups, label in ((by_bed, "bed"), (by_person, "person")):
        for key, items in groups.items():
            items.sort(key=lambda s: s.date_from)
            for a, b in zip(items, items[1:], strict=False):
                assert a.date_to <= b.date_from, f"H7 ({label}) overlap {key}: {a.id} {b.id}"
    # H8 and H2 on every date
    for items in by_room.values():
        room = items[0].bed.room
        days = defaultdict(list)
        for s in items:
            d = s.date_from
            while d < s.date_to:
                days[d].append(s)
                d += timedelta(days=1)
        for d, occ in days.items():
            assert len(occ) <= room.capacity, f"H8: {room.code} on {d}: {len(occ)} > {room.capacity}"
            shifts = {s.employee.shift for s in occ if s.employee_id}
            assert len(shifts) <= 1, f"H2: day/night mix in {room.code} on {d}"


@pytest.mark.django_db
def test_h1_h2_h4_h5_h7_h8_all_shift_lists_in_date_order(materials_db, user_factory, capsys):
    files = _files()
    assert len(files) >= 1
    actor = user_factory(role="superadmin")
    assert_no_hard_violations()  # initial state
    report = []
    for path in files:
        batch = imports.upload(path.name, path.read_bytes(), actor)
        assert batch.status == ImportStatus.PARSED, batch.file_errors
        result = imports.apply_batch(batch, actor)
        for stay in result["proposals"]:
            stay.status = StayStatus.CONFIRMED
            stay.save(update_fields=["status"])
        s = result["stats"]
        report.append((path.name, batch.stats["arrival"], batch.stats["departure"], s["allocated"], s["own_bed"],
                       s["pending"], s["newcomers_created"], s["released"]))
    assert_no_hard_violations()
    with capsys.disabled():
        print("\nfile | arrivals | departures | allocated | own_bed | pending | newcomers | released")
        for row in report:
            print(" | ".join(str(x) for x in row))
