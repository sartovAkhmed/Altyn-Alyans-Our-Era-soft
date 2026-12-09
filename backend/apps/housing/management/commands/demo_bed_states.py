"""Demo data: one floor with every bed state (partner on shift, booked, pending, guest, repair) for the 3D views.

Usage: python manage.py demo_bed_states [--floor ID]
Without --floor: the floor of the demo worker's bed (their own room is left alone).
"""
from django.core.management.base import BaseCommand, CommandError

from apps.accounts.models import Role, User
from apps.camps.models import Floor
from apps.housing.services import ACTIVE, seed_demo_bed_states, stay_queryset, today


class Command(BaseCommand):
    help = "Give beds of one floor different states (demo for the 3D dorm views)"

    def add_arguments(self, parser):
        parser.add_argument("--floor", type=int)

    def handle(self, *args, **opts):
        actor = User.objects.filter(role=Role.SUPERADMIN).order_by("id").first()
        if actor is None:
            raise CommandError("No superadmin user: run seed_materials first")
        keep_room = None
        if opts["floor"]:
            floor = Floor.objects.get(pk=opts["floor"])
        else:
            worker = User.objects.filter(role=Role.WORKER, is_demo=True, employee__isnull=False).order_by("id").first()
            stay = worker and stay_queryset().filter(ACTIVE, employee_id=worker.employee_id, date_to__gt=today()).first()
            if not stay:
                raise CommandError("No demo worker with a bed: pass --floor")
            floor, keep_room = stay.bed.room.floor, stay.bed.room_id
        done = seed_demo_bed_states(floor, actor, keep_room_id=keep_room)
        for state, what in done.items():
            self.stdout.write(f"{state}: {what}")
