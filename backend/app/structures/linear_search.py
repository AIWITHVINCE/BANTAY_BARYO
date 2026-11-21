from collections.abc import Sequence
from typing import Any


def linear_search(items: Sequence[Any], query: str) -> list[Any]:
    """Walk items in order and return case-insensitive partial matches."""
    needle = " ".join(query.casefold().split())
    if not needle:
        return list(items)
    matches: list[Any] = []
    for item in items:
        values = []
        for field in ("name", "location", "purok_or_location_name", "description"):
            values.append(getattr(item, field, None) or (item.get(field, "") if isinstance(item, dict) else ""))
        haystack = " ".join(str(value) for value in values).casefold()
        if needle in " ".join(haystack.split()):
            matches.append(item)
    return matches

