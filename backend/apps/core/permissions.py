"""Shared DRF permissions and queryset scoping (A6, A7, A9). The UI only hides; the server decides."""

from rest_framework.permissions import SAFE_METHODS, BasePermission

from apps.accounts.models import Role

STAFF_ROLES = {Role.SUPERADMIN, Role.COMMANDANT, Role.HR, Role.SPORT_ADMIN, Role.INSTRUCTOR}


def has_role(user, *roles) -> bool:
    return bool(user and user.is_authenticated and user.role in roles)


class RolePermission(BasePermission):
    """Usage: permission_classes = [roles(Role.SUPERADMIN, Role.COMMANDANT)].

    Optional `read_roles` allow GET for extra roles.
    """

    allowed: tuple = ()
    read_allowed: tuple = ()

    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated):
            return False
        if user.role in self.allowed:
            return True
        return request.method in SAFE_METHODS and user.role in self.read_allowed


def roles(*allowed, read=()):
    return type("RolePermission_" + "_".join(allowed), (RolePermission,), {"allowed": tuple(allowed), "read_allowed": tuple(read)})


def camp_scope(user):
    """Camp ids the user may see for housing data. None = all camps."""
    if user.role in (Role.SUPERADMIN, Role.HR):
        return None
    if user.role == Role.SPORT_ADMIN:
        ids = list(user.sport_camps.values_list("id", flat=True))
        return ids or None
    camp_id = user.effective_camp_id
    return [camp_id] if camp_id else []


def filter_by_camp(qs, user, field: str = "camp"):
    """Restrict queryset to user's camps (A6). `field` is the lookup path to Camp."""
    ids = camp_scope(user)
    if ids is None:
        return qs
    return qs.filter(**{f"{field}__in": ids})


def can_access_camp(user, camp_id) -> bool:
    ids = camp_scope(user)
    return ids is None or camp_id in ids


def assert_camp_access(user, camp_id):
    """A6: a foreign camp looks like 'not found' (404), not 'forbidden'."""
    from django.http import Http404

    if not can_access_camp(user, camp_id):
        raise Http404
