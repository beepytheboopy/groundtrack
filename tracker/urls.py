from django.urls import path

from tracker import views

app_name = "tracker"

urlpatterns = [
    path("", views.index, name="index"),
    path("api/satellites/", views.api_satellites, name="api_satellites"),
    path("api/tle/<int:norad_id>/", views.api_tle, name="api_tle"),
    path("api/passes/", views.api_passes, name="api_passes"),
]
