# Draws notes.ico: a rounded notepad with a yellow top band and ruled lines.
import sys
from PIL import Image, ImageDraw, ImageFilter
S = 1024
def grad(size, top, bot):
    g = Image.new("RGB", (1, size[1]))
    for y in range(size[1]):
        k = y / max(1, size[1] - 1)
        g.putpixel((0, y), tuple(round(a + (b - a) * k) for a, b in zip(top, bot)))
    return g.resize(size)
m = 64
mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([m, m, S - m, S - m], 205, fill=255)
body = grad((S, S), (255, 255, 255), (240, 239, 235))
band_h = 330
body.paste(grad((S, band_h), (255, 219, 77), (252, 190, 20)), (0, 0))
d = ImageDraw.Draw(body)
d.rectangle([0, band_h, S, band_h + 10], fill=(214, 158, 12))
for x in range(m + 52, S - m, 76):
    d.ellipse([x - 13, band_h + 46, x + 13, band_h + 72], fill=(196, 194, 188))
for y in (560, 690, 820):
    d.rounded_rectangle([m + 100, y, S - m - (100 if y != 820 else 360), y + 26], 13, fill=(190, 188, 182))
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
sh = Image.new("RGBA", (S, S), (0, 0, 0, 0))
sh.paste((0, 0, 0, 90), (0, 14), mask)
img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(18)))
img.paste(body, (0, 0), mask)
img.resize((256, 256), Image.LANCZOS).save(sys.argv[1], sizes=[(s, s) for s in (16, 20, 24, 32, 40, 48, 64, 128, 256)])
img.resize((512, 512), Image.LANCZOS).save(sys.argv[2])
