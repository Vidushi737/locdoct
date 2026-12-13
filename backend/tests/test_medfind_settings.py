"""Unit tests for MedFind configuration parsing (no database required)."""

import pytest

from app.modules.medfind.service import (
    DEFAULT_FRESH_WINDOW_HOURS,
    _coerce_fresh_window_hours,
)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (24, 24),
        ("24", 24),
        (" 48 ", 48),
        (72.0, 72),
    ],
)
def test_fresh_window_setting_accepts_json_numbers_and_numeric_strings(
    raw: object, expected: int
) -> None:
    assert _coerce_fresh_window_hours(raw) == expected


@pytest.mark.parametrize(
    "raw",
    [None, True, False, 0, -5, "0", "-3", "abc", "", "24.5", 24.5, [], {}],
)
def test_fresh_window_setting_rejects_invalid_values(raw: object) -> None:
    assert _coerce_fresh_window_hours(raw) is None


def test_default_fresh_window_is_one_day() -> None:
    assert DEFAULT_FRESH_WINDOW_HOURS == 24
