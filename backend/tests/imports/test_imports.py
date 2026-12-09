"""Import validation (RULES 1.6), repeated upload diff, manual overrides, row correction, apply."""

import io
from datetime import date, datetime, timedelta

import pytest
from openpyxl import Workbook

from apps.housing.models import PendingDecision, Stay, StayStatus
from apps.imports import services as imports
from apps.imports.models import ImportStatus, RowStatus
from apps.staff.models import Employee

HEADERS = ["№", "Таб. №", "ФИО", "Пол", "Подразделение", "Должность", "Смена", "Лагерь", "Дата заезда", "Дата выезда",
           "Примечание"]
SEX = {"M": "М", "F": "Ж"}
SHIFT = {"DAY": "Дневная", "NIGHT": "Ночная"}


def emp_row(e, d_from, d_to, note=""):
    return [None, e.tab_number, e.full_name, SEX[e.sex], e.department.name if e.department else "", e.position,
            SHIFT[e.shift], e.camp.name, d_from, d_to, note]


def make_xlsx(arrivals, departures=(), headers=HEADERS, sheets=("Заезд", "Выезд"), title_rows=3, shift_date="20.03.2027"):
    wb = Workbook()
    wb.remove(wb.active)
    for name, rows in zip(sheets, (arrivals, departures), strict=False):
        ws = wb.create_sheet(name)
        ws.append([f"Список работников на вахту: заезд {shift_date}"])
        for _ in range(title_rows - 1):
            ws.append([])
        ws.append(headers)
        for i, r in enumerate(rows, start=1):
            r = list(r)
            r[0] = i
            ws.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def fmt(d):
    return d.strftime("%d.%m.%Y")


@pytest.fixture
def actor(user_factory):
    return user_factory(role="superadmin")


@pytest.fixture
def people(materials_db):
    """Employees with a partner on an assigned bed (from data, no hardcoded numbers)."""
    from apps.camps.models import Bed

    bed = Bed.objects.filter(partner_a__isnull=False, partner_b__isnull=False, room__status="active").select_related(
        "partner_a__department", "partner_a__camp", "partner_b__department", "partner_b__camp").order_by("code").first()
    others, taken = [], {bed.partner_a_id, bed.partner_b_id}
    for e in Employee.objects.select_related("department", "camp").order_by("tab_number")[:40]:
        if e.id in taken or e.partner_id in taken:
            continue
        others.append(e)
        taken |= {e.id, e.partner_id}
        if len(others) == 5:
            break
    return bed.partner_a, bed.partner_b, others


FAR = date(2027, 3, 20)


def rows_by_tab(batch, sheet="arrival"):
    return {r.raw.get("tab_number"): r for r in batch.rows.filter(sheet=sheet)}


def codes(items):
    return {i["code"] for i in items}


# --------------------------------------------------------------------------- whole-file rejects
def test_import_missing_sheet_rejects_file(actor, people):
    content = make_xlsx([emp_row(people[0], fmt(FAR), fmt(FAR + timedelta(15)))], sheets=("Заезд",))
    batch = imports.upload("x.xlsx", content, actor)
    assert batch.status == ImportStatus.REJECTED
    assert "missing_sheet" in codes(batch.file_errors)
    assert batch.rows.count() == 0


def test_import_missing_column_rejects_file(actor, people):
    headers = [h for h in HEADERS if h != "Смена"]
    row = emp_row(people[0], fmt(FAR), fmt(FAR + timedelta(15)))
    del row[6]
    batch = imports.upload("x.xlsx", make_xlsx([row], headers=headers), actor)
    assert batch.status == ImportStatus.REJECTED
    assert "missing_columns" in codes(batch.file_errors)


def test_import_not_excel_rejected(actor):
    batch = imports.upload("x.xlsx", b"not an excel file", actor)
    assert batch.status == ImportStatus.REJECTED and "unreadable" in codes(batch.file_errors)


def test_import_header_found_by_names_not_positions(actor, people):
    a = people[2][0]
    order = [10, 2, 1, 0, 3, 4, 5, 6, 7, 8, 9]  # shuffled columns, extra title row
    headers = [HEADERS[i] for i in order]
    row = emp_row(a, fmt(FAR), fmt(FAR + timedelta(15)))
    batch = imports.upload("x.xlsx", make_xlsx([[row[i] for i in order]], headers=headers, title_rows=5), actor)
    assert batch.status == ImportStatus.PARSED
    r = rows_by_tab(batch)[a.tab_number]
    assert r.status == RowStatus.OK, r.errors


# --------------------------------------------------------------------------- row errors / warnings
def test_import_row_errors(actor, people):
    others = people[2]
    d1, d2 = fmt(FAR), fmt(FAR + timedelta(15))
    rows = [
        emp_row(others[0], d1, d2),
        emp_row(others[1], d1, d2),
        emp_row(others[2], d1, d2),
        emp_row(others[3], d1, d2),
        emp_row(others[4], d1, d2),
    ]
    rows[0][1] = ""  # empty tab
    rows[1][3] = "X"  # bad sex
    rows[2][6] = "Вечерняя"  # bad shift
    rows[3][7] = "Несуществующий лагерь"  # unknown camp
    rows[4][8] = "2027/03/20"  # bad date format
    batch = imports.upload("x.xlsx", make_xlsx(rows), actor)
    assert batch.status == ImportStatus.PARSED  # row errors never reject the file
    errs = {r.row_no: codes(r.errors) for r in batch.rows.filter(sheet="arrival")}
    assert set().union(*errs.values()) >= {"tab_required", "sex_invalid", "shift_invalid", "camp_unknown", "date_invalid"}
    assert batch.stats["errors"] == 5


def test_import_departure_before_arrival_is_row_error(actor, people):
    a = people[2][0]
    batch = imports.upload("x.xlsx", make_xlsx([emp_row(a, fmt(FAR), fmt(FAR - timedelta(1)))]), actor)
    assert "date_order" in codes(rows_by_tab(batch)[a.tab_number].errors)


def test_import_duplicate_tab_is_row_error(actor, people):
    a = people[2][0]
    row = emp_row(a, fmt(FAR), fmt(FAR + timedelta(15)))
    batch = imports.upload("x.xlsx", make_xlsx([row, list(row)]), actor)
    assert all("duplicate_tab" in codes(r.errors) for r in batch.rows.filter(sheet="arrival"))


def test_h7_import_partner_arriving_same_dates_is_error(actor, people):
    pa, pb, _ = people
    d1, d2 = fmt(FAR), fmt(FAR + timedelta(15))
    batch = imports.upload("x.xlsx", make_xlsx([emp_row(pa, d1, d2), emp_row(pb, d1, d2)]), actor)
    for r in batch.rows.filter(sheet="arrival"):
        assert any(e["code"] == "partner_overlap" and e.get("rule_code") == "H7" for e in r.errors)


def test_import_real_date_cells_accepted(actor, people):
    a = people[2][0]
    row = emp_row(a, datetime(2027, 3, 20), datetime(2027, 4, 4))
    batch = imports.upload("x.xlsx", make_xlsx([row]), actor)
    r = rows_by_tab(batch)[a.tab_number]
    assert r.status == RowStatus.OK and r.raw["date_from"] == "20.03.2027"


def test_import_warnings_mismatch_both_sheets_newcomer(actor, people):
    a, b = people[2][0], people[2][1]
    d1, d2 = fmt(FAR), fmt(FAR + timedelta(15))
    changed = emp_row(a, d1, d2)
    changed[2] = a.full_name + " Изменён"
    newcomer = emp_row(b, d1, d2)
    newcomer[1] = "NEW-" + b.tab_number
    newcomer[10] = "Новый сотрудник, место не закреплено"
    dep = emp_row(a, fmt(FAR - timedelta(15)), d1)
    batch = imports.upload("x.xlsx", make_xlsx([changed, newcomer], [dep]), actor)
    rows = rows_by_tab(batch)
    assert {"field_mismatch", "in_both_sheets"} <= codes(rows[a.tab_number].warnings)
    assert rows[a.tab_number].diff["fields"]["full_name"]["file"].endswith("Изменён")
    nc = rows["NEW-" + b.tab_number]
    assert nc.is_newcomer and "newcomer" in codes(nc.warnings) and "same_name" in codes(nc.warnings)
    assert batch.stats["newcomers"] == 1


def test_import_unknown_values_never_crash(actor):
    rows = [[None, 123.0, None, None, None, None, None, None, 45, "abc", None]]
    batch = imports.upload("x.xlsx", make_xlsx(rows), actor)
    assert batch.status == ImportStatus.PARSED
    assert batch.rows.get().status == RowStatus.ERROR


# --------------------------------------------------------------------------- diff, overrides, correction
def test_import_repeated_upload_shows_only_changes(actor, people):
    a, b = people[2][0], people[2][1]
    d1, d2 = fmt(FAR), fmt(FAR + timedelta(15))
    content = make_xlsx([emp_row(a, d1, d2), emp_row(b, d1, d2)])
    first = imports.upload("x.xlsx", content, actor)
    imports.apply_batch(first, actor)
    stays_before = Stay.objects.exclude(status=StayStatus.CANCELLED).count()

    same = imports.upload("x.xlsx", content, actor)
    assert same.previous_id == first.id
    assert same.stats["unchanged"] == 2 and same.stats["changed"] == 0
    assert all(r.status == RowStatus.UNCHANGED for r in same.rows.filter(sheet="arrival"))
    imports.apply_batch(same, actor)
    assert Stay.objects.exclude(status=StayStatus.CANCELLED).count() == stays_before  # no duplicates

    changed = imports.upload("x.xlsx", make_xlsx([emp_row(a, d1, fmt(FAR + timedelta(10))), emp_row(b, d1, d2)]), actor)
    rows = rows_by_tab(changed)
    assert rows[a.tab_number].diff["change"] == "changed"
    assert rows[a.tab_number].diff["previous"]["date_to"]["now"] == fmt(FAR + timedelta(10))
    assert rows[b.tab_number].status == RowStatus.UNCHANGED
    imports.apply_batch(changed, actor)
    stays = Stay.objects.filter(employee=a).exclude(status=StayStatus.CANCELLED).filter(date_from=FAR)
    assert [s.date_to for s in stays] == [FAR + timedelta(10)]


def test_import_manual_override_choice_per_row(actor, people):
    a = people[2][0]
    a.manual_overrides = {"position": {"value": a.position, "by": None}}
    a.save()
    row = emp_row(a, fmt(FAR), fmt(FAR + timedelta(15)))
    row[5] = "Новая должность из файла"
    batch = imports.upload("x.xlsx", make_xlsx([row]), actor)
    r = rows_by_tab(batch)[a.tab_number]
    field = r.diff["fields"]["position"]
    assert field["manual"] is True and field["choice"] == "system"
    assert "manual_override" in codes(r.warnings)
    imports.update_row(r, None, {"position": "file"}, actor)
    imports.apply_batch(batch, actor)
    a.refresh_from_db()
    assert a.position == "Новая должность из файла"


def test_import_row_correction_revalidates(actor, people):
    a = people[2][0]
    row = emp_row(a, fmt(FAR), fmt(FAR + timedelta(15)))
    row[3] = "?"
    batch = imports.upload("x.xlsx", make_xlsx([row]), actor)
    r = rows_by_tab(batch)[a.tab_number]
    assert r.status == RowStatus.ERROR
    r = imports.update_row(r, {"sex": SEX[a.sex]}, None, actor)
    assert r.status == RowStatus.OK and not r.errors
    batch.refresh_from_db()
    assert batch.stats["errors"] == 0


# --------------------------------------------------------------------------- apply
def test_import_apply_newcomer_created_and_allocated(actor, people):
    b = people[2][1]
    row = emp_row(b, fmt(FAR), fmt(FAR + timedelta(15)), note="Новый сотрудник, место не закреплено")
    row[1] = "NEW-" + b.tab_number
    row[2] = "Новиков Тест"
    batch = imports.upload("x.xlsx", make_xlsx([row]), actor)
    result = imports.apply_batch(batch, actor)
    emp = Employee.objects.get(tab_number="NEW-" + b.tab_number)
    assert emp.is_newcomer
    assert result["stats"]["newcomers_created"] == 1
    assert result["stats"]["allocated"] + result["stats"]["pending"] == 1
    batch.refresh_from_db()
    assert batch.status == ImportStatus.APPLIED


def test_import_departure_closes_stay(actor, materials_db):
    stay = Stay.objects.filter(employee__isnull=False, status=StayStatus.CONFIRMED).select_related(
        "employee__department", "employee__camp").order_by("-date_to", "id").first()
    e = stay.employee
    dep_date = stay.date_to - timedelta(days=2)
    batch = imports.upload("x.xlsx", make_xlsx([], [emp_row(e, fmt(stay.date_from), fmt(dep_date))]), actor)
    result = imports.apply_batch(batch, actor)
    stay.refresh_from_db()
    assert stay.date_to == dep_date and result["stats"]["released"] == 1


def test_h3_import_own_bed_busy_goes_to_pending(actor, people):
    pa, pb, _ = people
    # partner pb lives on the shared bed over the arrival dates -> pa cannot take own bed
    bed = pa.beds_as_a.first() or pa.beds_as_b.first()
    Stay.objects.filter(bed=bed, date_to__gt=FAR).exclude(status=StayStatus.CANCELLED).update(status=StayStatus.CANCELLED)
    Stay.objects.create(bed=bed, employee=pb, date_from=FAR - timedelta(5), date_to=FAR + timedelta(5),
                        status=StayStatus.CONFIRMED)
    batch = imports.upload("x.xlsx", make_xlsx([emp_row(pa, fmt(FAR), fmt(FAR + timedelta(15)))]), actor)
    result = imports.apply_batch(batch, actor)
    assert result["stats"]["pending"] == 1
    d = PendingDecision.objects.get(employee=pa, resolved_at__isnull=True)
    assert d.kind == "own_bed_busy" and d.rule_code == "H3"
    assert d.reason["params"]["until"] == (FAR + timedelta(5)).isoformat()


def test_import_api_upload_and_apply(api_client_for, people):
    client = api_client_for(role="hr")
    a = people[2][0]
    content = make_xlsx([emp_row(a, fmt(FAR), fmt(FAR + timedelta(15)))])
    f = io.BytesIO(content)
    f.name = "Вахта_2027-03-20.xlsx"
    resp = client.post("/api/v1/imports", {"file": f}, format="multipart")
    assert resp.status_code == 201, resp.content
    body = resp.json()
    assert body["shift_date"] == "2027-03-20" and body["stats"]["arrival"] == 1
    detail = client.get(f"/api/v1/imports/{body['id']}").json()
    assert len(detail["rows"]) == 1
    row = detail["rows"][0]
    resp = client.patch(f"/api/v1/imports/{body['id']}/rows/{row['id']}", {"raw": {"full_name": a.full_name}},
                        format="json")
    assert resp.status_code == 200
    resp = client.post(f"/api/v1/imports/{body['id']}/apply")
    assert resp.status_code == 200, resp.content
    assert set(resp.json()["stats"]) >= {"released", "allocated", "own_bed", "pending", "newcomers_created"}


def test_import_worker_forbidden(api_client_for):
    assert api_client_for(role="worker").get("/api/v1/imports").status_code == 403
