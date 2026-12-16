from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from . import services


class AssistantView(APIView):
    """GET: is the assistant on. POST {messages: [{role, text}], page?, lang?} → {reply}. Any signed-in user."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "assistant"

    def get_throttles(self):
        return super().get_throttles() if self.request.method == "POST" else []

    def get(self, request):
        return Response({"enabled": services.is_enabled()})

    def post(self, request):
        d = request.data
        lang = d.get("lang") or request.user.language or "ru"
        return Response(services.chat(request.user, d.get("messages"), d.get("page") or "", lang))
