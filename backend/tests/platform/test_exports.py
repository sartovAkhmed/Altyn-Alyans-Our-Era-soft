import csv
import io

import pytest
from openpyxl import load_workbook

pytestmark = pytest.mark.django_db

REPORTS = ["housing_on_date", "free_beds", "shortage", "employees", "sport_attendance"]


def _export(client, report, fmt, **extra):
    return client.post("/api/v1/exports", {"report": report, "format": fmt, **extra}, format="json")


def test_reports_catalog(admin_client):
    r = admin_client.get("/api/v1/exports/reports")
    assert r.status_code == 200
    assert {x["code"] for x in r.data} == set(REPORTS)
    assert all(x["fields"] and {"key", "label"} == set(x["fields"][0]) for x in r.data)


def test_xlsx_export_with_selected_fields(admin_client):
    r = _export(admin_client, "employees", "xlsx", fields=["tab_number", "full_name"])
    assert r.status_code == 200
    assert "spreadsheetml" in r["Content-Type"] and 'filename="employees_' in r["Content-Disposition"]
    ws = load_workbook(io.BytesIO(r.content)).active
    assert ws.max_column == 2 and ws.max_row > 100


def test_csv_export_utf8_bom_and_semicolon(admin_client):
    r = _export(admin_client, "employees", "csv", fields=["tab_number", "full_name"])
    assert r.status_code == 200 and r.content.startswith(b"\xef\xbb\xbf")
    rows = list(csv.reader(io.StringIO(r.content.decode("utf-8-sig")), delimiter=";"))
    assert len(rows[0]) == 2 and len(rows) > 100


def test_pdf_export(admin_client):
    r = _export(admin_client, "employees", "pdf", fields=["tab_number", "full_name", "department"], filters={"search": "a"})
    assert r.status_code == 200 and r.content.startswith(b"%PDF") and r["Content-Type"] == "application/pdf"


@pytest.mark.parametrize("report", REPORTS)
@pytest.mark.parametrize("fmt", ["xlsx", "csv", "pdf"])
def test_every_report_in_every_format(admin_client, report, fmt):
    r = _export(admin_client, report, fmt)
    assert r.status_code == 200, getattr(r, "data", r.content[:200])
    assert "attachment" in r["Content-Disposition"] and len(r.content) > 50


def test_housing_report_on_seeded_date_has_rows(admin_client):
    from apps.housing.models import Stay

    stay = Stay.objects.exclude(status="cancelled").first()
    r = _export(admin_client, "housing_on_date", "csv", filters={"date": stay.date_from.isoformat()})
    assert len(r.content.decode("utf-8-sig").splitlines()) > 1


def test_a6_report_is_scoped_to_commandant_camp(commandant_client, commandant):
    r = _export(commandant_client, "employees", "csv", fields=["tab_number", "camp"])
    rows = list(csv.reader(io.StringIO(r.content.decode("utf-8-sig")), delimiter=";"))[1:]
    assert rows and {row[1] for row in rows} == {commandant.camp.name}


def test_export_validation(admin_client):
    assert _export(admin_client, "nope", "csv").data["code"] == "unknown_report"
    assert _export(admin_client, "employees", "doc").data["code"] == "unknown_format"
    assert _export(admin_client, "employees", "csv", fields=["bogus"]).data["code"] == "unknown_fields"
    assert _export(admin_client, "housing_on_date", "csv", filters={"date": "oops"}).status_code == 400


def test_export_templates_crud_is_per_owner(admin_client, api_client_for):
    body = {"name": "Мой набор", "report": "employees", "fields": ["tab_number"], "format": "csv", "filters": {}}
    r = admin_client.post("/api/v1/export-templates", body, format="json")
    assert r.status_code == 201
    pk = r.data["id"]
    assert len(admin_client.get("/api/v1/export-templates").data) == 1
    assert admin_client.patch(f"/api/v1/export-templates/{pk}", {"name": "Другой"}, format="json").data["name"] == "Другой"
    other = api_client_for(role="hr")
    assert other.get("/api/v1/export-templates").data == []
    assert other.get(f"/api/v1/export-templates/{pk}").status_code == 404
    assert admin_client.post("/api/v1/export-templates", {**body, "fields": ["bogus"]}, format="json").status_code == 400
    assert admin_client.delete(f"/api/v1/export-templates/{pk}").status_code == 204


def test_a9_export_requires_staff_role(api_client_for):
    assert _export(api_client_for(role="worker"), "employees", "csv").status_code == 403
