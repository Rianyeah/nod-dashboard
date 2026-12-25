"""Build-time mitigation only for the ephemeral runner and NOD image."""
import importlib
import importlib.util
import os
from importlib.metadata import version
from pathlib import Path
from datetime import datetime, timezone

if os.getenv("NOD_IMAGE_BUILD") != "1":
    raise SystemExit("Only for isolated NOD builds")
if version("Pillow") == "13.0.0":
    if datetime.now(timezone.utc).date().isoformat() > "2027-01-10":
        raise SystemExit("CVE-2026-137940 mitigation expired. Upgrade Pillow and audit again.")
    import PIL
    root = Path(PIL.__file__).resolve().parent
    for module in ("PIL.ImageMath", "PIL._imagingmath"):
        spec = importlib.util.find_spec(module)
        if spec and spec.origin:
            target = Path(spec.origin).resolve()
            if target.parent != root:
                raise SystemExit("Unexpected Pillow layout")
            target.unlink()
    importlib.invalidate_caches()
    for module in ("PIL.ImageMath", "PIL._imagingmath"):
        if importlib.util.find_spec(module) is not None:
            raise SystemExit("ImageMath is still available")
    print("Disabled ImageMath for CVE-2026-137940 on Pillow 13.0.0")
