"""Export builder services: report catalog, file generation, saved templates (Q16)."""

from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _

from apps.audit.services import log_action, snapshot
from apps.core.exceptions import ServiceError

from .models import ExportTemplate
from .reports import REPORTS
from .writers import CONTENT_TYPES, render

FORMATS = tuple(CONTENT_TYPES)


def list_reports() -> list[dict]:
    return [
        {"code": r.code, "title": str(r.title), "fields": [{"key": k, "label": str(label)} for k, label in r.fields],
         "filters": r.filters}
        for r in REPORTS.values()
    ]


def validate_selection(report: str, fields, fmt: str) -> tuple:
    if report not in REPORTS:
        raise ServiceError(_("Unknown report"), code="unknown_report")
    if fmt not in FORMATS:
        raise ServiceError(_("Unknown format"), code="unknown_format")
    rep = REPORTS[report]
    valid = {k for k, _label in rep.fields}
    fields = list(fields or rep.default_keys())
    unknown = [f for f in fields if f not in valid]
    if unknown:
        raise ServiceError(_("Unknown fields"), code="unknown_fields", params={"fields": unknown})
    if not fields:
        raise ServiceError(_("Select at least one field"), code="no_fields")
    return rep, fields


def generate_export(user, report: str, fields, fmt: str, filters: dict | None = None) -> tuple[bytes, str, str]:
    """Return (content, content_type, filename). Data is scoped to the user's camps."""
    rep, fields = validate_selection(report, fields, fmt)
    filters = dict(filters or {})
    try:
        rows = rep.build(user, filters)
    except (ValueError, TypeError) as exc:
        raise ServiceError(_("Invalid filters"), code="invalid_filters", params={"error": str(exc)})
    labels = dict(rep.fields)
    headers = [str(labels[f]) for f in fields]
    table = [[row.get(f, "") for f in fields] for row in rows]
    content = render(fmt, str(rep.title), headers, table)
    log_action(user, "export.generate", object_type="export", object_id=report,
               after={"report": report, "format": fmt, "fields": fields, "filters": filters, "rows": len(table)})
    filename = f"{report}_{timezone.localdate():%Y%m%d}.{fmt}"
    return content, CONTENT_TYPES[fmt], filename


def save_template(actor, template: ExportTemplate | None, data: dict) -> ExportTemplate:
    validate_selection(data.get("report", getattr(template, "report", "")), data.get("fields", getattr(template, "fields", [])),
                       data.get("format", getattr(template, "format", "xlsx")))
    with transaction.atomic():
        if template is None:
            template = ExportTemplate.objects.create(owner=actor, **data)
            log_action(actor, "export_template.create", template, after=snapshot(template))
        else:
            before = snapshot(template)
            for key, value in data.items():
                setattr(template, key, value)
            template.save()
            log_action(actor, "export_template.update", template, before=before, after=snapshot(template))
    return template


def delete_template(actor, template: ExportTemplate):
    before = snapshot(template)
    pk = template.pk
    with transaction.atomic():
        template.delete()
        log_action(actor, "export_template.delete", object_type="exports.exporttemplate", object_id=pk, before=before)
