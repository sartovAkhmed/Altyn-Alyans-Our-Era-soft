"""File writers for exports: xlsx (openpyxl), csv (UTF-8 BOM, ';'), pdf (reportlab, Cyrillic TTF font)."""

import csv
import io
import logging
import os
from datetime import date, datetime

from django.utils.translation import gettext as _

logger = logging.getLogger(__name__)

CONTENT_TYPES = {
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "csv": "text/csv; charset=utf-8",
    "pdf": "application/pdf",
}

FONT_CANDIDATES = [
    "C:/Windows/Fonts/arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    "/usr/share/fonts/dejavu/DejaVuSans.ttf",
    "/Library/Fonts/Arial.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
]


def _text(value) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return _("Yes") if value else _("No")
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d %H:%M")
    if isinstance(value, date):
        return value.isoformat()
    return str(value)


def write_xlsx(headers: list[str], rows: list[list], title: str) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill
    from openpyxl.utils import get_column_letter

    wb = Workbook()
    ws = wb.active
    ws.title = str(title)[:31]
    ws.append(headers)
    for cell in ws[1]:
        cell.font = Font(bold=True)
        cell.fill = PatternFill("solid", fgColor="FCB018")
    for row in rows:
        ws.append([v if isinstance(v, (int, float, date)) and not isinstance(v, bool) else _text(v) for v in row])
    for i, header in enumerate(headers, start=1):
        width = max([len(str(header))] + [len(_text(r[i - 1])) for r in rows[:200]]) + 2
        ws.column_dimensions[get_column_letter(i)].width = min(width, 50)
    ws.freeze_panes = "A2"
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def write_csv(headers: list[str], rows: list[list]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf, delimiter=";", lineterminator="\r\n")
    writer.writerow(headers)
    for row in rows:
        writer.writerow([_text(v) for v in row])
    return buf.getvalue().encode("utf-8-sig")


def _register_font() -> str:
    """Register a Cyrillic-capable TTF and return its name; Helvetica (no Cyrillic) is the last resort."""
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont

    paths = [os.environ.get("EXPORT_PDF_FONT", "")] + FONT_CANDIDATES
    for path in paths:
        if path and os.path.isfile(path):
            try:
                pdfmetrics.registerFont(TTFont("ExportFont", path))
                return "ExportFont"
            except Exception:  # corrupt font: try the next one
                logger.warning("Cannot load PDF font %s", path)
    logger.warning("No Cyrillic TTF font found; set EXPORT_PDF_FONT. Falling back to Helvetica.")
    return "Helvetica"


def write_pdf(headers: list[str], rows: list[list], title: str) -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    font = _register_font()
    cell = ParagraphStyle("cell", fontName=font, fontSize=7, leading=9)
    head = ParagraphStyle("head", parent=cell, fontSize=7.5)
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4), leftMargin=24, rightMargin=24, topMargin=24, bottomMargin=24,
                            title=str(title))
    data = [[Paragraph(h, head) for h in headers]] + [[Paragraph(_text(v).replace("&", "&amp;").replace("<", "&lt;"), cell)
                                                       for v in row] for row in rows]
    table = Table(data, repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#FCB018")),
        ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#A7A7A7")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    title_style = ParagraphStyle("title", fontName=font, fontSize=14, leading=18)
    doc.build([Paragraph(str(title), title_style), Spacer(1, 8), table])
    return buf.getvalue()


def render(fmt: str, title: str, headers: list[str], rows: list[list]) -> bytes:
    if fmt == "xlsx":
        return write_xlsx(headers, rows, title)
    if fmt == "csv":
        return write_csv(headers, rows)
    if fmt == "pdf":
        return write_pdf(headers, rows, title)
    raise ValueError(fmt)
