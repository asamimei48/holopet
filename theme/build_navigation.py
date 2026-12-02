"""Compose original Footer image layers; do not draw replacement shapes."""
import json
from PIL import Image


def build_navigation(folder, config):
    nav = config.get('navigation')
    if not nav:
        return
    evidence = json.loads((folder / 'source/navigation-footer.json').read_text('utf8'))
    sprites = evidence['sprites']
    ratio = 2
    # Original shadow extends 8 units beyond the 632x144 footer on each side.
    result = Image.new('RGBA', ((632 + 16) * ratio, (144 + 16) * ratio))
    def image(name, color=None, alpha=1):
        im = Image.open(folder / 'assets' / (name + '.png')).convert('RGBA')
        if color:
            mask = im.getchannel('A')
            im = Image.new('RGBA', im.size, color)
            im.putalpha(mask)
        if alpha != 1:
            im.putalpha(im.getchannel('A').point(lambda a: round(a * alpha)))
        return im
    def sliced(name, width, height, color=None, alpha=1):
        im = image(name, color, alpha)
        meta = sprites[name]
        b = meta['border']
        sw, sh = im.size
        w, h = round(width * ratio), round(height * ratio)
        cap = 100 / meta['pixels_per_unit'] * ratio
        sx = [0, b['x'], sw - b['z'], sw]
        sy = [0, b['w'], sh - b['y'], sh]
        dx = [0, round(b['x'] * cap), w - round(b['z'] * cap), w]
        dy = [0, round(b['w'] * cap), h - round(b['y'] * cap), h]
        out = Image.new('RGBA', (w, h))
        for y in range(3):
            for x in range(3):
                tw, th = dx[x + 1] - dx[x], dy[y + 1] - dy[y]
                if tw <= 0 or th <= 0:
                    continue
                x0, y0 = sx[x], sy[y]
                x1, y1 = sx[x + 1], sy[y + 1]
                if x1 <= x0:
                    x0 = max(0, x0 - .5)
                    x1 = x0 + 1
                if y1 <= y0:
                    y0 = max(0, y0 - .5)
                    y1 = y0 + 1
                out.paste(im.crop((x0, y0, x1, y1)).resize((tw, th), Image.Resampling.LANCZOS), (dx[x], dy[y]))
        return out
    result.alpha_composite(sliced('ui_999_shadow_b8_a35_r72_9s', 648, 160))
    result.alpha_composite(sliced('ui_999_base_r72_9s', 632, 144,
                                 config['palette'][nav['colorSlot']], nav['backgroundOpacity']), (16, 16))
    result.alpha_composite(sliced('ui_999_outline_w6_r72_9s', 632, 144,
                                 nav['outlineColor'], nav['outlineOpacity']), (16, 16))
    # Original separators are horizontal local groups rotated -90 in Unity.
    # Their child images form line, dot, diamond, dot, line; alpha is .15.
    for center in (216, 416):
        separator = Image.new('RGBA', (96 * ratio, 16 * ratio))
        for x, width, height, name in [
            (-39, 18, 3, 'ui_999_base_r1_9s'), (-19, 6, 6, 'ui_999_base_r3_9s'),
            (19, 6, 6, 'ui_999_base_r3_9s'), (39, 18, 3, 'ui_999_base_r1_9s')]:
            im = sliced(name, width, height, '#FFFFFF', .15)
            separator.alpha_composite(im, (round((48 + x - width / 2) * ratio), round((8 - height / 2) * ratio)))
        separator.alpha_composite(image('ui_999_img_kira_02_wh', '#FFFFFF', .15).resize((32, 32), Image.Resampling.LANCZOS), (80, 0))
        separator = separator.transpose(Image.Transpose.ROTATE_270)
        result.alpha_composite(separator, (round((8 + center - 8) * ratio), round((8 + 72 - 48) * ratio)))
    result.save(folder / 'derived' / nav['background'])
    print('Built original Footer layers:', config['id'])
