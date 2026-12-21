"""Cut a static bold TTF from the site's own font, for the split-flap digits."""
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
root = Path(__file__).parent
f = TTFont(root.parent.parent / "node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2")
f = instantiateVariableFont(f, {"wght": 650, "wdth": 88})
f.flavor = None
f.save(root / ".textures/archivo.ttf")
