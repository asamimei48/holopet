"""Tint only the original game count/wearing sprites; geometry stays unchanged."""
from PIL import Image, ImageColor


def build_costumes(folder, config):
    page = config.get('costumePage')
    if not page:
        return
    for key, color in [('count', page['countColor']), ('wearing', page['wearingColor'])]:
        source = Image.open(folder / 'assets' / page['assets'][key]).convert('RGBA')
        rgba = ImageColor.getcolor(color, 'RGBA')
        target = Image.new('RGBA', source.size, rgba)
        target.putalpha(source.getchannel('A').point(lambda a: round(a * rgba[3] / 255)))
        target.save(folder / 'derived' / f'costume-{key}.png')
    # The game's Thumbnail GraphicMask points at its base_r44 Image, not at
    # the square RawImage. Bake that exact nine-slice alpha at source density.
    source = Image.open(folder / 'assets' / page['assets']['base']).convert('RGBA')
    top,right,bottom,left = page['slices']['base']['slice']
    factor = 2 / page['scale']
    width,height = round(page['cellWidth']*factor),round(page['cellHeight']*factor)
    widths = page['slices']['base']['width']
    dt,dr,db,dl = [round(v*factor) for v in widths]
    sx=[0,left,source.width-right,source.width]; sy=[0,top,source.height-bottom,source.height]
    dx=[0,dl,width-dr,width];dy=[0,dt,height-db,height]
    mask=Image.new('RGBA',(width,height))
    for y in range(3):
        for x in range(3):
            size=(dx[x+1]-dx[x],dy[y+1]-dy[y])
            if min(size)<=0:continue
            mask.paste(source.crop((round(sx[x]),round(sy[y]),round(sx[x+1]),round(sy[y+1]))).resize(size,Image.Resampling.LANCZOS),(dx[x],dy[y]))
    mask.save(folder / 'derived' / 'costume-thumbnail-mask.png')
