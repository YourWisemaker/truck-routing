from django.conf import settings
from django.http import HttpResponse
from django.utils.cache import patch_vary_headers


def cors_middleware(get_response):
    """Lets the listed frontends call the API. No credentials are involved."""

    def middleware(request):
        # Preflights are answered here because the views only accept GET or POST.
        preflight = request.method == "OPTIONS"
        response = HttpResponse(status=204) if preflight else get_response(request)
        patch_vary_headers(response, ["Origin"])
        origin = request.headers.get("Origin")
        if origin in settings.CORS_ORIGINS:
            response["Access-Control-Allow-Origin"] = origin
            response["Access-Control-Allow-Methods"] = "GET, POST"
            response["Access-Control-Allow-Headers"] = "Content-Type"
            response["Access-Control-Max-Age"] = "86400"
        return response

    return middleware
