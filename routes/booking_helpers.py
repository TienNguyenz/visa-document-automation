"""
Shared constants and helper functions for booking routes.
"""
from __future__ import annotations

from core.helpers import get_vision_model  # noqa: F401  — re-export
from config import Config


def get_serpapi_key() -> str:
    return Config.SERPAPI_KEY
