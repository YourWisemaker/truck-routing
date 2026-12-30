import time

import requests
from django.http import JsonResponse
from django.urls import path


def health(request):
    return JsonResponse({"status": "ok"})


def probe(request):
    """Temporary: checks upstream APIs from the hosting provider's IPs."""
    n = 100
    out = {}
    calls = {
        "open_meteo": lambda: requests.get("https://api.open-meteo.com/v1/forecast", params={
            "latitude": ",".join(str(round(30 + i * 0.1, 2)) for i in range(n)),
            "longitude": ",".join(str(round(-100 + i * 0.1, 2)) for i in range(n)),
            "hourly": "wind_speed_10m,rain,showers,snowfall", "forecast_days": 3}, timeout=30),
        "met_no": lambda: requests.get("https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=40&lon=-100",
            headers={"User-Agent": "weather-truck-routing-demo"}, timeout=30),
        "valhalla": lambda: requests.post("https://valhalla1.openstreetmap.de/route", json={
            "locations": [{"lat": 41.8781, "lon": -87.6298}, {"lat": 39.7392, "lon": -104.9903}],
            "costing": "truck", "alternates": 2}, timeout=60),
        "osrm": lambda: requests.get("https://router.project-osrm.org/route/v1/driving/-87.6,41.8;-104.9,39.7?alternatives=3", timeout=30),
        "photon": lambda: requests.get("https://photon.komoot.io/api/?q=denver&limit=2", timeout=30),
    }
    for name, call in calls.items():
        t = time.time()
        try:
            r = call()
            out[name] = [r.status_code, len(r.content), round(time.time() - t, 2), r.text[:200] if r.status_code != 200 else ""]
        except requests.RequestException as e:
            out[name] = str(e)
    return JsonResponse(out)


urlpatterns = [path("api/health", health), path("api/probe", probe)]
