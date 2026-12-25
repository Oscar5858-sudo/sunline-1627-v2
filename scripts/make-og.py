"""Generate a 1200x630 Open Graph card (og.png) for SUNLINE — poidh Base bounty #1627."""
import os
from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
BG_PATH = os.path.join('assets', 'dawn-earth.jpg')

if os.path.exists(BG_PATH):
    src = Image.open(BG_PATH).convert('RGB')
    scale = max(W / src.width, H / src.height)
    nw, nh = int(src.width * scale), int(src.height * scale)
    src = src.resize((nw, nh), Image.LANCZOS)
    left = (nw - W) // 2
    top = (nh - H) // 2
    img = src.crop((left, top, left + W, top + H)).convert('RGBA')
    scrim = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(scrim)
    for x in range(680):
        alpha = int(225 * (1 - x / 680) ** 1.4)
        sd.line([(x, 0), (x, H)], fill=(5, 8, 17, alpha))
    img = Image.alpha_composite(img, scrim).convert('RGB')
else:
    img = Image.new('RGB', (W, H), (5, 8, 17))

d = ImageDraw.Draw(img)

def load_font(size, bold=False):
    candidates = (
        ['DejaVuSans-Bold.ttf', 'Arial Bold.ttf']
        if bold
        else ['DejaVuSans.ttf', 'Arial.ttf']
    )
    for name in candidates:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()

d.text((76, 148), 'POIDH BASE BOUNTY #1627', font=load_font(20, True), fill=(245, 184, 65))
d.text((72, 206), 'SUNLINE', font=load_font(92, True), fill=(240, 244, 248))
d.text((76, 318), 'Good news, in 3D.', font=load_font(32), fill=(226, 232, 240))
d.text((76, 372), 'Verified global progress from', font=load_font(22), fill=(148, 163, 184))
d.text((76, 402), 'live public RSS feeds.', font=load_font(22), fill=(148, 163, 184))
d.text((76, 524), 'poidh.xyz/base/bounty/1627', font=load_font(19), fill=(56, 189, 248))
d.text((76, 556), 'Open Source  ·  MIT Licensed', font=load_font(18), fill=(100, 116, 139))

img.save('og.png', 'PNG')
print('og.png written (1200x630)')
