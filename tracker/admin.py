from django.contrib import admin

from tracker.models import TLECache


@admin.register(TLECache)
class TLECacheAdmin(admin.ModelAdmin):
    list_display = ("norad_id", "name", "fetched_at")
    search_fields = ("norad_id", "name")
