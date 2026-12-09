"""Gettext helper that works without GNU gettext (uses babel + polib).

Usage (from backend/, with the venv python):
    python scripts/i18n.py extract   # scan apps/*.py, merge new msgids into locale/*/LC_MESSAGES/django.po
    python scripts/i18n.py compile   # compile every django.po into django.mo

`extract` keeps existing translations; new msgids get an empty msgstr
(translate them in the .po files, then run `compile`).
"""
import io
import sys
from pathlib import Path

import polib
from babel.messages.extract import extract_from_dir

ROOT = Path(__file__).resolve().parent.parent
LOCALE = ROOT / "locale"
LANGS = ("ru", "en", "ky")
KEYWORDS = {
    "_": None, "gettext": None, "gettext_lazy": None, "gettext_noop": None,
    "ngettext": (1, 2), "ngettext_lazy": (1, 2), "pgettext": ((1, "c"), 2),
    "pgettext_lazy": ((1, "c"), 2),
}
SKIP = ("migrations", ".venv", "tests", "__pycache__")


def collect():
    found = {}
    method_map = [("**.py", "python")]
    for fname, lineno, msg, _comments, ctx in extract_from_dir(
        str(ROOT / "apps"), method_map=method_map, keywords=KEYWORDS,
        comment_tags=(), strip_comment_tags=False,
        directory_filter=lambda d: not any(s in Path(d).parts for s in SKIP),
    ):
        plural = None
        if isinstance(msg, tuple):
            msg, plural = msg[0], msg[1]
        key = (ctx, msg)
        found.setdefault(key, (plural, []))[1].append(f"{Path(fname).as_posix()}:{lineno}")
    return found


def extract():
    found = collect()
    for lang in LANGS:
        path = LOCALE / lang / "LC_MESSAGES" / "django.po"
        path.parent.mkdir(parents=True, exist_ok=True)
        po = polib.pofile(str(path)) if path.exists() else polib.POFile()
        po.metadata = po.metadata or {
            "Project-Id-Version": "altyn-alyans", "Language": lang,
            "MIME-Version": "1.0", "Content-Type": "text/plain; charset=UTF-8",
            "Content-Transfer-Encoding": "8bit",
        }
        existing = {(e.msgctxt, e.msgid): e for e in po}
        for (ctx, msg), (plural, occ) in found.items():
            e = existing.get((ctx, msg))
            if e is None:
                e = polib.POEntry(msgid=msg, msgid_plural=plural or "", msgctxt=ctx)
                po.append(e)
            e.occurrences = [tuple(o.rsplit(":", 1)) for o in occ]
            e.obsolete = False
        for e in po:
            if (e.msgctxt, e.msgid) not in found:
                e.obsolete = True
        po.save(str(path))
        print(f"{lang}: {len([e for e in po if not e.obsolete])} msgids, "
              f"{len(po.untranslated_entries())} untranslated")


def compile_():
    for lang in LANGS:
        path = LOCALE / lang / "LC_MESSAGES" / "django.po"
        if path.exists():
            polib.pofile(str(path)).save_as_mofile(str(path.with_suffix(".mo")))
            print(f"compiled {path.with_suffix('.mo')}")


if __name__ == "__main__":
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    {"extract": extract, "compile": compile_}.get(cmd, lambda: sys.exit(__doc__))()
