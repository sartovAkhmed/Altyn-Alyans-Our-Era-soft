"""Pagination used by large lists: `?page=&page_size=` -> `{count, results}`."""

from rest_framework.pagination import PageNumberPagination


class StandardPagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 500


def paginate(request, queryset_or_list, serializer_fn):
    """Paginate any list-like with a plain function serializer. Returns a DRF Response."""
    paginator = StandardPagination()
    page = paginator.paginate_queryset(queryset_or_list, request)
    return paginator.get_paginated_response([serializer_fn(x) for x in page])
