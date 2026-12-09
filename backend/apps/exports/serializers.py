from rest_framework import serializers

from .models import ExportTemplate


class ExportRequestSerializer(serializers.Serializer):
    report = serializers.CharField()
    fields = serializers.ListField(child=serializers.CharField(), required=False)
    format = serializers.CharField(required=False, default="xlsx")
    filters = serializers.DictField(required=False, default=dict)


class ExportTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = ExportTemplate
        fields = ["id", "name", "report", "fields", "format", "filters", "created_at"]
        read_only_fields = ["created_at"]
