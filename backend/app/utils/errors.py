from __future__ import annotations

from fastapi import HTTPException


class ApiProblem(HTTPException):
    """HTTP error with a client-safe message (never contains tracebacks or server paths)."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(status_code=status_code, detail=detail)
