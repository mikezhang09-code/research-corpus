"""Turn NotebookLM client failures into readable API errors.

An expired Google session surfaces from notebooklm-py in several shapes
(``AuthError``, or a ``ValueError`` about a missing CSRF token when the app
host serves its signed-out landing page). Map all of them to one 503 with the
fix spelled out, instead of leaking the raw library message.
"""

from __future__ import annotations

from fastapi import HTTPException

LOGIN_EXPIRED_DETAIL = (
    'NotebookLM login expired. Run "uv run notebooklm login" in the VM desktop '
    "terminal to sign in again."
)

_LOGIN_MARKERS = (
    "CSRF token not found",
    "Authentication expired",
    "notebooklm login",
)


def is_login_expired(exc: BaseException) -> bool:
    try:
        from notebooklm.exceptions import AuthError
    except ImportError:  # pragma: no cover - library always installed here
        AuthError = None  # type: ignore[assignment,misc]
    if AuthError is not None and isinstance(exc, AuthError):
        return True
    message = str(exc)
    return any(marker in message for marker in _LOGIN_MARKERS)


def nlm_unavailable_reason(exc: BaseException) -> str:
    """Short, user-facing reason NotebookLM could not be reached."""
    if is_login_expired(exc):
        return LOGIN_EXPIRED_DETAIL
    return f"NotebookLM is unreachable right now ({type(exc).__name__})."


def nlm_http_error(action: str, exc: BaseException) -> HTTPException:
    """HTTPException for a failed NotebookLM call: 503 when logged out, else 502."""
    if is_login_expired(exc):
        return HTTPException(503, LOGIN_EXPIRED_DETAIL)
    return HTTPException(502, f"{action}: {exc}")
