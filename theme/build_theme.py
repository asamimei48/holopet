"""Compile original sprite layers into CSS skins.

python theme/build_theme.py                 # build every theme, in parallel
python theme/build_theme.py 00014 00037     # build only these themes
python theme/build_theme.py --jobs 4        # cap the parallel workers

Each theme is independent, so the work is spread over CPU cores instead of
compositing 30+ themes one after another.
"""
from pathlib import Path
import concurrent.futures, json, os, subprocess, sys
from PIL import Image

ROOT = Path(__file__).resolve().parent
arguments = sys.argv[1:]
jobs = None
if '--jobs' in arguments:
    index = arguments.index('--jobs')
    jobs = max(1, int(arguments[index + 1]))
    del arguments[index:index + 2]
requested = [value for value in arguments if not value.startswith('--')]

themes = [pack.name for pack in sorted(ROOT.iterdir())
          if pack.is_dir() and len(pack.name) == 5 and pack.name.isascii() and pack.name.isdigit()
          and (pack/'theme.json').is_file()]

if not requested or len(requested) > 1:
    selected = requested or themes
    for name in selected:
        if len(name) != 5 or not name.isascii() or not name.isdigit():
            raise SystemExit(f'Theme ID must be five ASCII digits: {name}')
    # The voice-category evidence table is global, so it runs once.
    if (ROOT/'prepare_voice_page.py').is_file(): subprocess.run([sys.executable, str(ROOT/'prepare_voice_page.py')], check=True)
    workers = jobs or min(8, os.cpu_count() or 4)
    print(f'Building {len(selected)} themes with {workers} workers', flush=True)

    def build(name):
        result = subprocess.run([sys.executable, str(Path(__file__).resolve()), name],
                                capture_output=True, text=True, encoding='utf-8', errors='replace')
        return name, result.returncode, (result.stdout or '') + (result.stderr or '')

    failures = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as executor:
        for name, code, output in executor.map(build, selected):
            if code == 0:
                print(f'  [{name}] ok', flush=True)
            else:
                failures.append(name)
                print(f'  [{name}] failed\n{output[-2000:]}', flush=True)
    if failures:
        raise SystemExit('Failed themes: ' + ', '.join(failures))
    raise SystemExit(0)

name = requested[0]
if len(name) != 5 or not name.isascii() or not name.isdigit():
    raise SystemExit('Theme ID must be five ASCII digits')
folder = ROOT/name
config = json.loads((folder/'theme.json').read_text('utf8'))
assets = folder/'assets'
out = folder/'derived'
out.mkdir(exist_ok=True)
colors = {role:config['palette'][slot] for role,slot in config['colorSlots'].items()}
def sprite(name,color=None,alpha=1):
    im=Image.open(assets/(name+'.png')).convert('RGBA')
    if color:
        mask=im.getchannel('A');im=Image.new('RGBA',im.size,color);im.putalpha(mask)
    if alpha!=1:im.putalpha(im.getchannel('A').point(lambda a:round(a*alpha)))
    return im
def layer(base,outline,color,border,alpha=1,border_alpha=1):
    im=sprite(base,color,alpha)
    if outline:im.alpha_composite(sprite(outline,border,border_alpha))
    return im
def patch(im):
    # Preserve all original cap pixels. Add only a 2px centre for CSS slicing.
    w,h=im.size;result=Image.new('RGBA',(w+2,h+2))
    sx=[0,w//2,w//2,w];sy=[0,h//2,h//2,h]
    dx=[0,w//2,w//2+2,w+2];dy=[0,h//2,h//2+2,h+2]
    for y in range(3):
        for x in range(3):
            box=(sx[x],sy[y],sx[x+1] if x!=1 else sx[x]+1,sy[y+1] if y!=1 else sy[y]+1)
            result.paste(im.crop(box).resize((dx[x+1]-dx[x],dy[y+1]-dy[y])),(dx[x],dy[y]))
    return result
skins={
 'button-white':layer('ui_999_base_r44_9s','ui_999_outline_w6_r44_9s','#fff',colors['accent']),
 'button-filled':layer('ui_999_base_r44_9s','ui_999_outline_w6_r44_9s',colors['accent'],'#fff'),
 'select-outer':layer('ui_999_base_r48_9s','ui_999_outline_w4_r48_9s','#fff','#fff',.85,.85),
 'select-inner':sprite('ui_999_base_r36_9s',colors['selector']),
 'circle-white':layer('ui_999_base_r44_9s','ui_999_outline_w6_r44_9s','#fff',colors['circle']),
 'circle-filled':layer('ui_999_base_r44_9s','ui_999_outline_w6_r44_9s',colors['circle'],'#fff'),
 'slider-live':layer('ui_999_base_r28_9s','ui_999_outline_w5_r28_9s','#fff',colors['accent'],1,.55),
 'slider-title':layer('ui_999_base_r24_9s','ui_999_outline_w3_r24_9s','#fff',colors['accent']),
}
for name,im in skins.items():patch(im).save(out/(name+'.png'))
# Preserve the current 18px contour, then extend its filled side to the row bottom.
wave=Image.open(assets/'ui_999_pattern_wave_1_wh.png').convert('RGBA')
wave_alpha=wave.getchannel('A').transpose(Image.Transpose.FLIP_TOP_BOTTOM)
wave_w,wave_h=wave.size
fill_alpha=Image.new('L',(wave_w,wave_h),255)
contour_h=round(wave_h*18/31.2)
contour=wave_alpha.resize((wave_w,contour_h),Image.Resampling.LANCZOS)
fill_alpha.paste(contour,(0,0))
wave_fill=Image.new('RGBA',(wave_w,wave_h),'white')
wave_fill.putalpha(fill_alpha)
wave_fill.save(out/'voice-wave-fill-mask.png')
# The settings radios bake cyan into RGB. Replace that colour ramp with the
# active accent, retaining white highlights and the original alpha/geometry.
accent=tuple(bytes.fromhex(colors['accent'].lstrip('#')))
for source,dest in [('ui_999_radio_check_on','radio-on'),('ui_999_radio_btn_on_frame','radio-on-frame')]:
    im=sprite(source)
    pixels=[]
    for r,g,b,a in im.getdata():
        if b-r>8 and g-r>8:
            white=max(0,min(1,(r-40)/215))
            pixels.append(tuple(round(c+(255-c)*white) for c in accent)+(a,))
        else:pixels.append((r,g,b,a))
    im.putdata(pixels)
    (patch(im) if dest.endswith('frame') else im).save(out/(dest+'.png'))
# Bake the icon and circle into one square so browser button layout cannot
# move one relative to the other. Centre the visible alpha bounds, not padding.
circle=skins[config['selection']['circle']].resize((528,528),Image.Resampling.LANCZOS)
for role,size_key in [('menu','menuIconSize'),('close','closeIconSize'),('move','moveIconSize')]:
    icon=sprite(config['icons'][role],colors['circle'] if config['selection']['circle']=='circle-white' else '#fff')
    icon=icon.crop(icon.getchannel('A').getbbox())
    size=round(config[size_key]/config['circleSize']*528)
    icon.thumbnail((size,size),Image.Resampling.LANCZOS)
    # resize above the source resolution too; use even dimensions for exact centring
    ratio=size/max(icon.size)
    icon=icon.resize((max(2,round(icon.width*ratio/2)*2),max(2,round(icon.height*ratio/2)*2)),Image.Resampling.LANCZOS)
    result=circle.copy()
    result.alpha_composite(icon,((528-icon.width)//2,(528-icon.height)//2))
    result.save(out/f'circle-{role}.png')
print('Built theme:',config['id'],colors)
from build_binder import build_binder
build_binder(folder,config)
from build_navigation import build_navigation
build_navigation(folder,config)
from build_costumes import build_costumes
build_costumes(folder,config)
