import hmac
import secrets
import threading
import time
from collections import OrderedDict, defaultdict
from urllib.parse import urljoin, urlsplit
from flask import current_app, jsonify, request, session


CSRF_SESSION_KEY = "_csrf_token"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS", "TRACE"}
CSV_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def generate_csrf_token() -> str:
    """Return a per-session CSRF token, creating one if absent."""
    token = session.get(CSRF_SESSION_KEY)
    if not token:
        token = secrets.token_urlsafe(32)
        session[CSRF_SESSION_KEY] = token
    return token


def validate_csrf_request():
    """Enforce CSRF token validation for state-changing requests."""
    if request.method in SAFE_METHODS:
        return None
    if not current_app.config.get("WTF_CSRF_ENABLED", True):
        return None

    # Allow auth decorators to return 401 on expired protected API sessions
    # rather than masking session expiry with a 400 CSRF error.
    is_login_or_public = request.path in {"/api/auth/login"}
    if not is_login_or_public and "user_id" not in session:
        return jsonify({"success": False, "message": "Authentication required."}), 401

    expected = session.get(CSRF_SESSION_KEY)
    provided = request.headers.get("X-CSRFToken")
    if not provided and request.form:
        provided = request.form.get("csrf_token")
    if not expected or not provided or not hmac.compare_digest(str(expected), str(provided)):
        return jsonify({"success": False, "message": "CSRF token missing or invalid."}), 400
    return None


def is_safe_redirect_url(target: str) -> bool:
    """Verify redirect target is a relative path on the current host."""
    if not target:
        return False
    cleaned = target.strip()
    if not cleaned or "\\" in cleaned or cleaned.startswith("//"):
        return False
    if any(ord(ch) < 32 for ch in cleaned):
        return False
    ref_url = urlsplit(request.host_url)
    test_url = urlsplit(urljoin(request.host_url, cleaned))
    return (
        test_url.scheme in ("http", "https")
        and ref_url.netloc == test_url.netloc
        and test_url.path.startswith("/")
    )


def sanitize_csv_cell(value) -> str:
    """Neutralize leading spreadsheet formula characters in CSV cells."""
    if value is None:
        return ""
    text = str(value)
    if text and text[0] in CSV_FORMULA_PREFIXES:
        return "'" + text
    return text


class FaceNonceRegistry:
    """Server-side single-use TTL store preventing cookie-replay of face verification."""

    def __init__(self, ttl_seconds: int = 120, max_entries: int = 10_000):
        self.ttl_seconds = ttl_seconds
        self.max_entries = max_entries
        self._tokens: OrderedDict[str, tuple[int, float]] = OrderedDict()
        self._lock = threading.Lock()

    def _evict_expired(self, now: float) -> None:
        expired = [k for k, (_, exp) in self._tokens.items() if exp <= now]
        for key in expired:
            self._tokens.pop(key, None)
        while len(self._tokens) >= self.max_entries:
            self._tokens.popitem(last=False)

    def issue(self, user_id: int) -> str:
        nonce = secrets.token_urlsafe(24)
        now = time.time()
        with self._lock:
            self._evict_expired(now)
            self._tokens[nonce] = (user_id, now + self.ttl_seconds)
        return nonce

    def consume(self, nonce: str | None, user_id: int) -> bool:
        if not nonce or not isinstance(nonce, str):
            return False
        now = time.time()
        with self._lock:
            self._evict_expired(now)
            entry = self._tokens.pop(nonce, None)
        if not entry:
            return False
        stored_user_id, expires_at = entry
        return stored_user_id == user_id and expires_at > now


class LoginRateLimiter:
    """Bounded sliding-window rate limiter tracking both per-(IP, id) and per-IP attempts."""

    def __init__(
        self,
        max_attempts_per_key: int = 10,
        max_attempts_per_ip: int = 50,
        window_seconds: int = 300,
        max_keys: int = 20_000,
    ):
        self.max_attempts_per_key = max_attempts_per_key
        self.max_attempts_per_ip = max_attempts_per_ip
        self.window_seconds = window_seconds
        self.max_keys = max_keys
        self._key_attempts: OrderedDict[str, list[float]] = OrderedDict()
        self._ip_attempts: defaultdict[str, list[float]] = defaultdict(list)
        self._lock = threading.Lock()

    def _prune_list(self, timestamps: list[float], cutoff: float) -> list[float]:
        return [t for t in timestamps if t > cutoff]

    def _prune_all(self, now: float) -> None:
        cutoff = now - self.window_seconds
        for k in list(self._key_attempts.keys()):
            kept = self._prune_list(self._key_attempts[k], cutoff)
            if kept:
                self._key_attempts[k] = kept
            else:
                self._key_attempts.pop(k, None)
        for ip in list(self._ip_attempts.keys()):
            kept = self._prune_list(self._ip_attempts[ip], cutoff)
            if kept:
                self._ip_attempts[ip] = kept
            else:
                self._ip_attempts.pop(ip, None)

    def is_blocked(self, ip: str, identifier: str) -> bool:
        key = f"{ip}:{identifier.lower()}"
        now = time.time()
        cutoff = now - self.window_seconds
        with self._lock:
            key_list = self._prune_list(self._key_attempts.get(key, []), cutoff)
            if key_list:
                self._key_attempts[key] = key_list
            else:
                self._key_attempts.pop(key, None)

            ip_list = self._prune_list(self._ip_attempts.get(ip, []), cutoff)
            if ip_list:
                self._ip_attempts[ip] = ip_list
            else:
                self._ip_attempts.pop(ip, None)

            return (
                len(key_list) >= self.max_attempts_per_key
                or len(ip_list) >= self.max_attempts_per_ip
            )

    def record_failure(self, ip: str, identifier: str) -> None:
        key = f"{ip}:{identifier.lower()}"
        now = time.time()
        with self._lock:
            if len(self._key_attempts) >= self.max_keys:
                self._prune_all(now)
            while len(self._key_attempts) >= self.max_keys:
                self._key_attempts.popitem(last=False)
            self._key_attempts.setdefault(key, []).append(now)
            self._key_attempts.move_to_end(key)
            self._ip_attempts[ip].append(now)

    def reset(self, ip: str, identifier: str) -> None:
        key = f"{ip}:{identifier.lower()}"
        with self._lock:
            self._key_attempts.pop(key, None)


face_nonce_registry = FaceNonceRegistry()
login_rate_limiter = LoginRateLimiter()
