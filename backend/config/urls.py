from django.http import JsonResponse
from django.urls import include, path


def health(request):
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path("api/health", health),
    path("api/", include("planner.urls")),
]

handler400 = "planner.views.bad_request"
handler404 = "planner.views.not_found"
handler500 = "planner.views.server_error"
