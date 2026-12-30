"""HTTP layer: parse, call the use case, map known failures to the error shape."""

from collections.abc import Callable
from functools import wraps

from django.http import HttpRequest, JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt

from planner.domain import UpstreamError
from planner.heatmap import build_heatmap
from planner.plan import build_plan
from planner.validation import InvalidInput, parse_plan, parse_trip


def error_response(status: int, code: str, message: str, **extra) -> JsonResponse:
    return JsonResponse({"error": {"code": code, "message": message, **extra}}, status=status)


def json_post(view: Callable[[HttpRequest], dict]) -> Callable[[HttpRequest], JsonResponse]:
    @wraps(view)
    def wrapped(request: HttpRequest) -> JsonResponse:
        if request.method != "POST":
            return error_response(405, "method_not_allowed", "Use POST.")
        try:
            return JsonResponse(view(request))
        except InvalidInput as error:
            return error_response(400, "invalid_input", error.message, fields=error.fields)
        except UpstreamError as error:
            return error_response(error.status, error.code, error.message)

    return wrapped


# csrf_exempt: the API has no cookies or sessions, so there is no login for another site to abuse.
@csrf_exempt
@json_post
def plan(request: HttpRequest) -> dict:
    return build_plan(*parse_plan(request.body, timezone.now()))


@csrf_exempt
@json_post
def heatmap(request: HttpRequest) -> dict:
    return build_heatmap(parse_trip(request.body, timezone.now()))


def bad_request(request: HttpRequest, exception: Exception) -> JsonResponse:
    return error_response(400, "invalid_input", "The request could not be read.", fields={})


def not_found(request: HttpRequest, exception: Exception) -> JsonResponse:
    return error_response(404, "not_found", "No such endpoint.")


def server_error(request: HttpRequest) -> JsonResponse:
    return error_response(500, "internal_error", "Something went wrong on our side.")
