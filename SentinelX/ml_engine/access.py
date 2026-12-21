"""Private, local operator key shared by the case API and the offline trainer."""

import os
import secrets
from pathlib import Path

KEY_FILE = Path(os.getenv("LOCALAPPDATA") or Path.home() / ".config") / "SentinelX" / "training.key"


def authorized(token):
    try:
        expected = KEY_FILE.read_text(encoding="ascii").strip()
    except (OSError, UnicodeError):
        return False
    return bool(
        token and token.isascii() and len(expected) >= 32 and secrets.compare_digest(token, expected)
    )


if __name__ == "__main__":
    # Use a new key only on initial setup. Never display or silently replace an existing secret.
    KEY_FILE.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if not KEY_FILE.exists():
        with os.fdopen(
            os.open(KEY_FILE, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w", encoding="ascii"
        ) as file:
            file.write(secrets.token_urlsafe(36) + "\n")
    print(f"Private training key file: {KEY_FILE}")
