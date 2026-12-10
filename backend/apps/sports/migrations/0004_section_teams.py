"""SP21: the number of teams and players moves from the sport object to its sections.

Data: for every "teams" object its teams become `teams_count` / `team_size` of each section on it, and the object keeps
only the field (`sport`) and its capacity. Teams of different sizes cannot be told by two numbers, so the old layout is
kept as the own layout (SP20) of every session that had none — booked seat codes stay valid.
"""

from django.db import migrations, models


def _teams(layout):
    return [t for t in (layout or {}).get("teams") or [] if isinstance(t, dict)]


def forwards(apps, schema_editor):
    SportObject = apps.get_model("sports", "SportObject")
    Section = apps.get_model("sports", "Section")
    Session = apps.get_model("sports", "Session")
    for obj in SportObject.objects.filter(layout_template="teams"):
        teams = _teams(obj.layout)
        if not teams:
            continue
        sizes = [int(t.get("size") or 0) for t in teams]
        uniform = len(set(sizes)) == 1 and not any(t.get("positions") for t in teams)
        # T1..Tn codes are what the section builds; other codes are kept through the session layout below.
        same_codes = [str(t.get("code", "")) for t in teams] == [f"T{i + 1}" for i in range(len(teams))]
        old_layout = dict(obj.layout)
        for section in Section.objects.filter(sport_object=obj, teams_count__isnull=True):
            section.teams_count = len(teams)
            section.team_size = max(sizes) or 1
            section.save(update_fields=["teams_count", "team_size"])
            if not (uniform and same_codes):
                Session.objects.filter(section=section, layout__isnull=True).update(layout=old_layout)
        obj.layout = {k: v for k, v in old_layout.items() if k != "teams"}
        obj.capacity = max(obj.capacity, sum(sizes))
        obj.save(update_fields=["layout", "capacity"])


def backwards(apps, schema_editor):
    SportObject = apps.get_model("sports", "SportObject")
    Section = apps.get_model("sports", "Section")
    for obj in SportObject.objects.filter(layout_template="teams"):
        section = Section.objects.filter(sport_object=obj, teams_count__isnull=False).first()
        if section and not _teams(obj.layout):
            teams = [{"code": f"T{i + 1}", "size": section.team_size or 1} for i in range(section.teams_count)]
            obj.layout = {**(obj.layout or {}), "teams": teams}
            obj.save(update_fields=["layout"])


class Migration(migrations.Migration):
    dependencies = [
        ("sports", "0003_session_layout_team_names"),
    ]

    operations = [
        migrations.AddField(model_name="section", name="teams_count", field=models.PositiveSmallIntegerField(blank=True, null=True)),
        migrations.AddField(model_name="section", name="team_size", field=models.PositiveSmallIntegerField(blank=True, null=True)),
        migrations.RunPython(forwards, backwards),
    ]
