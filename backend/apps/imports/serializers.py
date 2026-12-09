"""Import API shapes (docs/API.md «Импорт»). No business logic here."""

from rest_framework import serializers

from .messages import localize
from .models import ImportBatch, ImportRow


def batch_dict(b: ImportBatch, with_rows: bool = False, rows=None) -> dict:
    data = {
        "id": b.id,
        "file_name": b.file_name,
        "shift_date": b.shift_date.isoformat() if b.shift_date else None,
        "status": b.status,
        "uploaded_at": b.uploaded_at.isoformat() if b.uploaded_at else None,
        "uploaded_by": b.uploaded_by_id,
        "applied_at": b.applied_at.isoformat() if b.applied_at else None,
        "file_errors": localize(b.file_errors),
        "stats": b.stats or {},
        "is_repeat": b.previous_id is not None,
        "is_identical": bool(b.previous_id and b.previous and b.previous.file_hash == b.file_hash),
        "previous": b.previous_id,
    }
    if with_rows:
        data["rows"] = [row_dict(r) for r in (rows if rows is not None else b.rows.all())]
    return data


def row_dict(r: ImportRow) -> dict:
    return {
        "id": r.id,
        "sheet": r.sheet,
        "row_no": r.row_no,
        "raw": r.raw,
        "status": r.status,
        "errors": localize(r.errors),
        "warnings": localize(r.warnings),
        "diff": r.diff,
        "is_newcomer": r.is_newcomer,
        "employee_id": r.employee_id,
        "applied_at": r.applied_at.isoformat() if r.applied_at else None,
    }


class UploadInput(serializers.Serializer):
    file = serializers.FileField()


class RowPatchInput(serializers.Serializer):
    raw = serializers.DictField(required=False)
    diff_choices = serializers.DictField(child=serializers.ChoiceField(choices=["system", "file"]), required=False)
