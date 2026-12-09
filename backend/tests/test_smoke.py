from apps.camps.models import Bed


def test_materials_seeded(materials_db):
    assert Bed.objects.count() == 600
