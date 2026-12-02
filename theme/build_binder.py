"""Compose original HistoryBinder artwork; desktop layout is configured in theme.json.
No preview/screenshot is opened. Unity anchors, pivots, draw order and active flags
are preserved; only the root rectangle and spine height adapt to the desktop.
"""
import json, math
import numpy as np
from PIL import Image, ImageChops

def build_binder(folder, config):
    layout = config.get('binder')
    if not layout: return
    rows = json.loads((folder/'source/binder-prefab.json').read_text('utf8'))
    by = {r['id']: r for r in rows}
    by_go = {}
    for row in rows:
        go = row['data'].get('m_GameObject', {}).get('m_PathID')
        if go: by_go.setdefault(go, []).append(row)
    sprites = json.loads((folder/'source/binder-sprites.json').read_text('utf8'))
    root = next(r for r in rows if r['type']=='RectTransform' and r['path'].endswith('/ScaleRoot'))
    ratio = 2
    scale = layout['scale']
    size = (round(layout['width']*ratio), round(layout['height']*ratio))
    frame = Image.new('RGBA', size)
    inner_frame = Image.new('RGBA', size)
    spring = Image.new('RGBA', size)
    background_tile = None
    foreground = Image.new('RGBA', size)
    charms = {name: Image.new('RGBA', size) for name in ['band','chain','motif']}
    pivots = {}
    cache = {}
    def image(name):
        if name not in cache: cache[name] = Image.open(folder/'assets'/(name+'.png')).convert('RGBA')
        return cache[name].copy()
    def sliced(im, name, width, height):
        result = Image.new('RGBA', (width,height))
        meta = sprites[name];b = meta['border'];ppu = meta['pixels_per_unit']
        sw,sh=im.size
        left,right,top,bottom = [int(b[k]) for k in ['x','z','w','y']]
        factor = scale*ratio*100/ppu
        sx=[0,left,sw-right,sw];sy=[0,top,sh-bottom,sh]
        dx=[0,round(left*factor),width-round(right*factor),width]
        dy=[0,round(top*factor),height-round(bottom*factor),height]
        # Long gradient caps may exceed a small target: shrink them uniformly.
        for dest,total in [(dx,width),(dy,height)]:
            caps=dest[1]+total-dest[2]
            if caps>total:
                dest[1]=round(dest[1]*total/caps);dest[2]=dest[1]
        for y in range(3):
            for x in range(3):
                w,h=dx[x+1]-dx[x],dy[y+1]-dy[y]
                if w<=0 or h<=0:continue
                x0,y0=sx[x],sy[y];x1,y1=sx[x+1],sy[y+1]
                if x1==x0:x0=max(0,x0-1);x1=x0+1
                if y1==y0:y0=max(0,y0-1);y1=y0+1
                result.paste(im.crop((x0,y0,x1,y1)).resize((w,h),Image.Resampling.LANCZOS),(dx[x],dy[y]))
        return result
    def trans(x,y):return np.array([[1.,0,x],[0,1.,y],[0,0,1.]])
    def raster(im,matrix,is_foreground=False,charm=None,canvas=None):
        # Sprite pixels -> desktop pixels, including parent rotations.
        pts=matrix@np.array([[0,im.width,0,im.width],[0,0,im.height,im.height],[1,1,1,1]])
        x0,y0=np.floor(pts[:2].min(axis=1)).astype(int);x1,y1=np.ceil(pts[:2].max(axis=1)).astype(int)
        inv=np.linalg.inv(matrix)@trans(x0,y0)
        out=im.transform((int(x1-x0),int(y1-y0)),Image.Transform.AFFINE,tuple(inv[:2].flatten()),Image.Resampling.BICUBIC)
        (charms[charm] if charm else foreground if is_foreground else canvas if canvas is not None else frame).alpha_composite(out,(int(x0),int(y0)))
    raw_names=layout['textures']
    inner_base=layout['innerPanel']['baseSprite']
    inner_outline=layout['innerPanel']['outlineSprite']
    color_targets=set()
    for row in rows:
        if row['component']=='CharacterColorSetter' and row['path']=='':
            color_targets.update(p['m_PathID'] for p in row['data']['_targetGraphics'])
    records=[]
    inner_layers=[]
    def walk(row,pw,ph,parent,root_node=False):
        nonlocal background_tile
        d=row['data'];go=d['m_GameObject']['m_PathID'];parts=by_go.get(go,[])
        obj=by.get(go,{}).get('data',{})
        if not obj.get('m_IsActive',True):return
        path=row['path'];name=path.rsplit('/',1)[-1]
        if name in ['ContentRoot','BinderCommonOpenAnimation','BinderCommonCloseAnimation','BinderCommonSwitchAnimation']:return
        if root_node:w,h=pw,ph;matrix=parent
        else:
            a,z=d['m_AnchorMin'],d['m_AnchorMax'];p=d['m_Pivot'];delta=d['m_SizeDelta'];pos=d['m_AnchoredPosition']
            w=pw*(z['x']-a['x'])+delta['x'];h=ph*(z['y']-a['y'])+delta['y']
            if name=='BinderSpring':h=layout['page']['height']/scale-28
            x=pw*(a['x']+(z['x']-a['x'])*p['x'])+pos['x']-w*p['x']
            y=ph-(ph*(a['y']+(z['y']-a['y'])*p['y'])+pos['y']-h*p['y'])-h
            if '/ContentBackground/' in path and name == 'CharacterBackImage':
                # Desktop inner sheet: keep its fill, pattern, mask and outline
                # on the same inset rectangle, separate from the outer glass.
                inset=layout['innerPanel']['inset']/scale
                x=inset;y=layout['innerPanel']['insetY']/scale;w=pw-2*x;h=ph-2*y
            q=d['m_LocalRotation'];angle=-2*math.atan2(q['z'],q['w']);s=d['m_LocalScale']
            rotation=np.array([[math.cos(angle)*s['x'],-math.sin(angle)*s['y'],0],
                               [math.sin(angle)*s['x'],math.cos(angle)*s['y'],0],[0,0,1.]])
            pivot=(w*p['x'],h*(1-p['y']))
            matrix=parent@trans(x,y)@trans(*pivot)@rotation@trans(-pivot[0],-pivot[1])
            if name in ['BandTouchAnimationRoot','ChainTouchAnimationRoot','MotifTouchAnimationRoot']:
                point=matrix@np.array([*pivot,1])
                pivots[name.replace('TouchAnimationRoot','').lower()]=[float(point[0]/ratio),float(point[1]/ratio)]
        graphic=next((p for p in parts if p['component'] in ['VisionImage','VisionRawImage']),None)
        if graphic and w>0 and h>0:
            gd=graphic['data'];color=dict(gd['m_Color']);sp=graphic.get('sprite');asset=sp['name'] if sp else raw_names.get(name)
            # Keep the original middle outline and its gradient.
            if asset and color['a']>0:
                im=image(asset)
                # Preserve the prefab middle-layer alpha.
                if graphic['id'] in color_targets:
                    rgb=bytes.fromhex(config['palette']['color1'].lstrip('#'))
                    color.update(zip(['r','g','b'],[c/255 for c in rgb]))
                multipliers=[color[k] for k in ['r','g','b','a']]
                im=Image.merge('RGBA',tuple(ch.point(lambda v,m=m:round(v*m)) for ch,m in zip(im.split(),multipliers)))
                ww,hh=max(1,round(w*scale*ratio)),max(1,round(h*scale*ratio))
                if name=='CharacterBackImage':
                    # The source mask's alpha is zero; it never supplied an
                    # actual white sheet in the earlier renderer. Add that
                    # surface below both decorative textures, using its shape.
                    sheet=sliced(image(inner_base),inner_base,ww,hh)
                    sheet.putalpha(sheet.getchannel('A').point(lambda a:round(a*layout['innerPanel']['opacity'])))
                    # Inner sheet is composited after the middle glitter layer.
                    inner_layers.append((sheet,matrix@np.diag([w/ww,h/hh,1])))
                    records.append({'path':path+'/DesktopInnerSheet','asset':inner_base,'logicalSize':[w,h]})
                if name in ['CharacterBackImage','ui_999_pattern_glitter']:
                    tile_size=round((256 if name=='CharacterBackImage' else im.width/2)*scale*ratio)
                    tile=im.resize((tile_size,tile_size),Image.Resampling.LANCZOS)
                    if name=='CharacterBackImage': background_tile=tile.copy()
                    im=Image.new('RGBA',(ww,hh))
                    for yy in range(0,hh,tile_size):
                        for xx in range(0,ww,tile_size):im.alpha_composite(tile,(xx,yy))
                    mask_name=layout['middlePanel']['baseSprite'] if name=='ui_999_pattern_glitter' else inner_base
                    mask=sliced(image(mask_name),mask_name,ww,hh).getchannel('A')
                    im.putalpha(ImageChops.multiply(im.getchannel('A'),mask))
                elif sp and gd.get('m_Type')==1:im=sliced(im,asset,ww,hh)
                else:im=im.resize((ww,hh),Image.Resampling.LANCZOS)
                gradient=next((p for p in parts if p['component']=='LinearGradient'),None)
                if gradient:
                    stops=sorted(((1-v['position']['y'])/2,v['color']['a']) for v in gradient['data']['_colorSteps'])
                    alpha=np.interp(np.linspace(0,1,hh),[p[0] for p in stops],[p[1] for p in stops])
                    mask=Image.fromarray(np.tile(np.round(alpha*255).astype('uint8')[:,None],(1,ww)))
                    im.putalpha(ImageChops.multiply(im.getchannel('A'),mask))
                on_top='/BinderRingAnchorRoot/' in path
                charm=name.lower() if '/CharacterKey/' in path and name in ['Band','Chain','Motif'] else None
                if name!='CharacterBackImage':
                    spring_layer='/BinderSpringAnchorRoot/BinderSpring/' in path
                    raster(im,matrix@np.diag([w/ww,h/hh,1]),on_top,charm,spring if spring_layer else None)
                records.append({'path':path,'asset':asset,'logicalSize':[w,h], 'layer':charm or ('foreground' if on_top else 'background')})
        for child in d['m_Children']:
            if child['m_PathID'] in by:walk(by[child['m_PathID']],w,h,matrix)
    page=layout['page']
    matrix=trans(page['x']*ratio,page['y']*ratio)@np.diag([scale*ratio,scale*ratio,1])
    walk(root,page['width']/scale,page['height']/scale,matrix,True)
    for sheet, sheet_matrix in inner_layers:
        raster(sheet,sheet_matrix,canvas=inner_frame)
        outline=sliced(image(inner_outline),inner_outline,sheet.width,sheet.height)
        outline.putalpha(outline.getchannel('A').point(lambda a:round(a*layout['innerPanel']['outlineOpacity'])))
        raster(outline,sheet_matrix,canvas=inner_frame)
    # The original spring is taller than this desktop adaptation. Match its
    # vertical endpoints to the outer top and inner sheet bottom, preserving
    # its horizontal placement and its native artwork/outline.
    spring_box=spring.getchannel('A').getbbox()
    if not spring_box: raise RuntimeError('Binder spring artwork is empty')
    spring_crop=spring.crop(spring_box)
    target_top=round(layout['page']['y']*ratio)
    target_bottom=round((layout['page']['y']+layout['page']['height']-layout['innerPanel']['insetY'])*ratio)
    spring_crop=spring_crop.resize((spring_crop.width,target_bottom-target_top),Image.Resampling.LANCZOS)
    aligned=Image.new('RGBA',size)
    aligned.alpha_composite(spring_crop,(spring_box[0],target_top))
    # BinderSpringAnchorRoot is a sibling of ContentBackground, not part of
    # its 20-degree Y rotation. Keep its source draw order by rendering it as
    # a separate layer immediately below binder-frame.png in the DOM.
    aligned.save(folder/'derived/binder-spine.png')
    frame.save(folder/'derived/binder-frame.png')
    inner_frame.save(folder/'derived/binder-inner.png')
    if background_tile is None: raise RuntimeError('CharacterBackImage tile was not extracted')
    background_tile.save(folder/'derived/binder-background-tile.png')
    foreground.save(folder/'derived/binder-foreground.png')
    charm_layout={}
    for name,im in charms.items():
        box=im.getchannel('A').getbbox()
        if not box:
            # Character has no charm artwork: leave it out entirely (the shop
            # window renders nothing) instead of drawing a placeholder shape.
            continue
        assert name in pivots, name
        im.crop(box).save(folder/f'derived/binder-{name}.png')
        charm_layout[name]={'x':box[0]/ratio,'y':box[1]/ratio,'width':(box[2]-box[0])/ratio,
                            'height':(box[3]-box[1])/ratio,'pivot':pivots[name]}
    (folder/'derived/binder-charms.json').write_text(json.dumps(charm_layout,indent=2),'utf8')
    # Drop stale charm layers from an earlier build so nothing lingers on disk.
    for name in ('band','chain','motif'):
        if name not in charm_layout:
            (folder/f'derived/binder-{name}.png').unlink(missing_ok=True)
    (folder/'source/binder-render-layers.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),'utf8')
    print('Built HistoryBinder:',len(records),'composited image layers,',size)
