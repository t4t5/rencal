"""Record extra crates needed offline by NSH's generated packaging workspace."""
import json
from pathlib import Path
import tomllib

app = Path(__file__).resolve().parents[1] / "app"


def crates(lock):
    packages = tomllib.loads(lock.read_text())["package"]
    return {(p["name"], p["version"], p["checksum"]) for p in packages if "source" in p}


runner = crates(app / ".nsh/rust-describe/Cargo.lock")
native = crates(app / "native/Cargo.lock")
rows = (json.dumps(crate) for crate in sorted(runner - native))
(app / "packaging/linux/runner-deps.json").write_text("[\n  " + ",\n  ".join(rows) + "\n]\n")
