"""Curated dashboard content for Engage.

The dashboard is assembled from a small, fixed set of sections. The content is
deliberately static so the product has a clear shape without pretending to be a
live listings database.
"""

from __future__ import annotations

DASHBOARD_SECTIONS: list[dict[str, str]] = [
    {"id": "crews", "label": "Your Crews", "description": "Your people, plans and the aux."},
    {"id": "aux", "label": "Pass the Aux", "description": "Today's song and whose turn it is."},
    {"id": "progress", "label": "Your Progress", "description": "Budget, committed bills and subscriptions."},
]

DEFAULT_DASHBOARD_SECTIONS = [section["id"] for section in DASHBOARD_SECTIONS]
