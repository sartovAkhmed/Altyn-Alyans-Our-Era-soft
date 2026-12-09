"""Common error types. A rule violation is always returned with `rule_code` and a translatable message."""

from django.utils.translation import gettext as _
from rest_framework import status
from rest_framework.exceptions import APIException
from rest_framework.response import Response
from rest_framework.views import exception_handler


class RuleViolation(Exception):
    """Raised by services when a business rule (H1..H8, S1..S6, SP1..SP18, A1..A9) is violated.

    `message` must already be translated (wrap with gettext at raise site) or be a lazy string.
    `params` carries machine-readable details for the UI.
    """

    status_code = status.HTTP_409_CONFLICT

    def __init__(self, rule_code: str, message, params: dict | None = None, status_code: int | None = None):
        super().__init__(f"{rule_code}: {message}")
        self.rule_code = rule_code
        self.message = str(message)
        self.params = params or {}
        if status_code is not None:
            self.status_code = status_code

    def as_dict(self) -> dict:
        return {"rule_code": self.rule_code, "detail": self.message, "params": self.params}


class ServiceError(Exception):
    """Generic validation error from the service layer (not tied to a rule code)."""

    def __init__(self, message, code: str = "invalid", status_code: int = status.HTTP_400_BAD_REQUEST, params=None):
        super().__init__(str(message))
        self.message = str(message)
        self.code = code
        self.status_code = status_code
        self.params = params or {}


class RuleViolationAPIException(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = _("Rule violated")


def api_exception_handler(exc, context):
    if isinstance(exc, RuleViolation):
        return Response(exc.as_dict(), status=exc.status_code)
    if isinstance(exc, ServiceError):
        return Response({"code": exc.code, "detail": exc.message, "params": exc.params}, status=exc.status_code)
    return exception_handler(exc, context)
