"""Service requests API (docs/API.md, "Заявки"). Views only parse input and call services."""

import mimetypes

from django.http import FileResponse, Http404
from rest_framework import status as http
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.permissions import roles

from . import services

Authors = roles(*services.AUTHOR_ROLES)
Handlers = roles(*services.HANDLER_ROLES)


class RequestListView(APIView):
    """GET: own requests (worker, guest) or the camp's requests (commandant, superadmin). POST: new request."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        qs = services.visible_requests(request.user, request.query_params)
        return Response([services.request_dict(r) for r in qs])

    def post(self, request):
        if request.user.role not in services.AUTHOR_ROLES:
            self.permission_denied(request)
        req = services.create_request(
            request.user,
            request.data.get("category", ""),
            request.data.get("description", ""),
            request.FILES.get("photo"),
        )
        return Response(services.request_dict(req), status=http.HTTP_201_CREATED)


class RequestCancelView(APIView):
    permission_classes = [Authors]

    def post(self, request, pk):
        req = services.get_visible(request.user, pk)
        return Response(services.request_dict(services.cancel_request(request.user, req)))


class RequestStatusView(APIView):
    permission_classes = [Handlers]

    def post(self, request, pk):
        req = services.get_visible(request.user, pk)
        updated = services.set_status(request.user, req, request.data.get("status", ""), request.data.get("comment", ""))
        return Response(services.request_dict(updated))


class RequestPhotoView(APIView):
    """The photo is served only through this authorised endpoint, never from a public URL."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        req = services.get_visible(request.user, pk)
        if not req.photo:
            raise Http404
        try:
            fh = req.photo.open("rb")
        except FileNotFoundError:
            raise Http404 from None
        resp = FileResponse(fh, content_type=mimetypes.guess_type(req.photo.name)[0] or "application/octet-stream")
        resp["X-Content-Type-Options"] = "nosniff"
        resp["Cache-Control"] = "private, max-age=3600"
        return resp


