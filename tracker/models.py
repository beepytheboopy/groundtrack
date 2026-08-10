from django.db import models


class TLECache(models.Model):
    """Cached two-line element set for a satellite, refreshed periodically
    from CelesTrak. Pass predictions and live-map propagation both read
    from here so we only hit the upstream source a few times an hour."""

    norad_id = models.IntegerField(unique=True, db_index=True)
    name = models.CharField(max_length=128)
    line1 = models.CharField(max_length=80)
    line2 = models.CharField(max_length=80)
    fetched_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "TLE cache entry"
        verbose_name_plural = "TLE cache entries"

    def __str__(self) -> str:
        return f"{self.name} ({self.norad_id})"
