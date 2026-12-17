"""Small, local-only file operations shared by the installer and the workflow."""
import hashlib
import json
import os
from pathlib import Path
import tempfile

VERSION = "0.1.0"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def under(root, relative):
    """Constrain managed paths and refuse redirects through existing symlinks."""
    p = Path(relative)
    require(p.parts and not p.anchor and ".." not in p.parts, f"Unsafe path: {p}")
    path = root
    for part in p.parts:
        path = path / part
        require(not path.is_symlink(), f"Refusing symlink: {path}")
    return path


def write(path, data):
    if isinstance(data, str):
        data = data.encode("utf-8")
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
        os.replace(temporary, path)
    finally:
        Path(temporary).unlink(missing_ok=True)


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def save(path, record):
    write(path, json.dumps(record, ensure_ascii=False, indent=2) + "\n")


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(65536), b""):
            h.update(block)
    return h.hexdigest()
