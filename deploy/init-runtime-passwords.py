"""Provision independent Compose runtime credentials once, without printing them."""
import os
from pathlib import Path
import re
import secrets
import tempfile


def main():
    path = Path(".env")
    if not path.is_file():
        raise SystemExit("Run in the Compose directory after creating the deployment .env")
    names = ("API_DB_PASSWORD", "SENTIMENT_DB_PASSWORD", "GRADE_DB_PASSWORD")
    lines = path.read_text(encoding="utf-8-sig").splitlines(keepends=True)
    entries = {}
    for index, line in enumerate(lines):
        match = re.match(r"^\s*(?:export\s+)?(\w+)\s*=\s*(.*)$", line)
        if match:
            entries[match[1]] = (index, match[2].strip().strip("\"'"))
    missing = [name for name in names if not entries.get(name, (None, ""))[1] and not os.environ.get(name)]
    if os.name == "posix":
        path.chmod(0o600)
    if missing:
        for name in missing:
            assignment = f"{name}={secrets.token_hex(32)}\n"
            if name in entries:
                lines[entries[name][0]] = assignment
            else:
                if lines and not lines[-1].endswith("\n"):
                    lines.append("\n")
                lines.append(assignment)
        target = path.resolve(strict=True)
        with tempfile.NamedTemporaryFile(dir=target.parent, mode="w", encoding="utf-8",
                                         newline="\n", delete=False) as stream:
            temporary = Path(stream.name)
            stream.writelines(lines)
            stream.flush()
            os.fsync(stream.fileno())
        try:
            os.replace(temporary, target)
        finally:
            temporary.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
