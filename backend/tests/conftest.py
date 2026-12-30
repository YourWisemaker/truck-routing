import pytest
from django.core.cache import caches


@pytest.fixture(autouse=True)
def empty_caches():
    for cache in caches.all(initialized_only=False):
        cache.clear()
