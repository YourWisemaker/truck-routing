import os

DEBUG = os.environ.get("DEBUG") == "1"
SECRET_KEY = os.environ.get("SECRET_KEY", "dev-only-no-sessions-or-signing-used")
ALLOWED_HOSTS = os.environ.get("ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")
CORS_ORIGINS = os.environ.get("CORS_ORIGINS", "http://localhost:5173").split(",")
# Production uses a relay: Open-Meteo's daily limit is per IP and the API host's IP is shared.
WEATHER_API_URL = os.environ.get("WEATHER_API_URL", "https://api.open-meteo.com/v1/forecast")
ROOT_URLCONF = "config.urls"
USE_TZ = True

MIDDLEWARE = [
    "config.cors.cors_middleware",  # first, so error responses carry the headers too
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.gzip.GZipMiddleware",
]

# Separate stores, so thousands of forecasts cannot evict the few slow-to-build routes.
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "default",
        "OPTIONS": {"MAX_ENTRIES": 100},
    },
    "weather": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "weather",
        "OPTIONS": {"MAX_ENTRIES": 10_000},
    },
}

# Django only logs to the console when DEBUG is on. The host reads stderr.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "INFO"},
}
