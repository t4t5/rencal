"""Generate the Blood picker from the zone names available in the build."""
import json
import re
import sys
from pathlib import Path

zones = sorted(re.findall(r'"([^"]+)" => TZDATA\[', Path(sys.argv[1]).read_text()))
if not zones:
    raise SystemExit("Missing Caldir time-zone index")
print("namespace rencal")
print("const ZONE_NAMES: str = " + json.dumps(" ".join(zones)))
