import json
from pathlib import Path

# ISO 3166-1 alpha-2 codes offered in onboarding. Copied from frontend/src/data/countries.json, so
# update both together.
_CODES_FILE = Path(__file__).parent / "data" / "country_codes.json"
COUNTRY_CODES: frozenset[str] = frozenset(json.loads(_CODES_FILE.read_text(encoding="utf-8")))
