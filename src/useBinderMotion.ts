import { useLayoutEffect, type RefObject } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { onThemeWillChange, theme, themeAsset, themeDerived, useTheme } from './theme';
import { easeValue, trackValue } from './uiMotion';
import { BinderPhysics } from './binderPhysics';
import { binderOpeningFrame } from './binderOpening';

export function useBinderMotion(root: RefObject<HTMLDivElement | null>) {
  const { id, revision } = useTheme();
  useLayoutEffect(() => {
    const element=root.current!;
    const win=getCurrentWindow();
    const motion=theme.binder.motion;
    const physics=new BinderPhysics(motion.physics);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let disposed=false, visible=false, frame=0, hideFrame=0, last=0, opened=0, generation=0;
    let dpr=devicePixelRatio || 1;
    const cleanups:Array<()=>void>=[];
    const set=(name:string,value:string)=>element.style.setProperty(name,value);
    const paintOpening=(seconds:number)=>{
      const pose=binderOpeningFrame(motion.opening,theme.binder,seconds);
      set('--binder-spine-transform',pose.fixtures);
      set('--binder-background-transform',pose.background);
      set('--binder-content-transform',pose.content);
      set('--binder-fixtures-transform',pose.fixtures);
      set('--binder-background-alpha',String(pose.backgroundAlpha));
      set('--binder-spine-alpha',String(pose.spineAlpha));
      set('--binder-ring-alpha',String(pose.ringAlpha));
    };
    // Layout effects run before the new theme can paint in the previous pose.
    element.dataset.binderVisible='false';
    paintOpening(0);
    const stopTheme=onThemeWillChange(()=>{
      generation++;visible=false;
      cancelAnimationFrame(frame);cancelAnimationFrame(hideFrame);
      element.dataset.binderVisible='false';
      paintOpening(0);
    });
    const warmImage=(url:string)=>{
      const image=new Image();image.src=url;
      return image.decode().catch(error=>console.warn('Panel theme image',url,error));
    };
    const ready=Promise.all([
      ...Array.from(element.querySelectorAll('img')).map(image=>image.decode().catch(()=>{})),
      ...['binder-background-tile.png','navigation-footer.png','button-white.png','button-filled.png',
        'select-outer.png','select-inner.png'].map(name=>warmImage(themeDerived(name))),
      warmImage(themeAsset(theme.characterPage.shadow)),
      document.fonts.load(`16px "Pet-${id}-${revision}-jp"`).catch(()=>{}),
      document.fonts.load(`16px "Pet-${id}-${revision}-cjk"`).catch(()=>{}),
      document.fonts.load(`16px "Pet-${id}-${revision}-header"`).catch(()=>{}),
      document.fonts.load(`16px "Pet-${id}-${revision}-kr"`).catch(()=>{}),
    ]);
    const idle=(name:'band'|'chain'|'motif',seconds:number) => {
      const data=motion.idle[name];const t=Math.max(0,seconds-data.start)/motion.idle.duration;
      return data.angle*easeValue('InOutQuad',Math.floor(t)%2===0?t%1:1-t%1);
    };
    const draw=(now:number) => {
      frame=0;if(disposed || !visible)return;
      const seconds=(now-opened)/1000;
      const dt=last ? (now-last)/1000 : 0;last=now;
      if(reduced.matches)physics.reset();else physics.step(dt);
      const time=reduced.matches ? 10 : seconds;
      paintOpening(time);
      for(const name of ['band','chain','motif'] as const) {
        const angle=reduced.matches?0:trackValue(motion[name],time)+idle(name,time)+physics[name].angle*180/Math.PI;
        set(`--binder-${name}-angle`,`${angle}deg`);
      }
      if(!reduced.matches)frame=requestAnimationFrame(draw);
    };
    const show=async (value:boolean, nativeHide=false) => {
      const request=++generation;
      visible=value;cancelAnimationFrame(frame);cancelAnimationFrame(hideFrame);frame=hideFrame=0;last=0;
      if(!value){
        physics.reset();
        element.dataset.binderVisible='false';
        paintOpening(0);
        // Commit a transparent frame WHILE the WebView is still visible.
        // The next native show can then never expose the cached final pose.
        if(nativeHide)hideFrame=requestAnimationFrame(()=>{
          hideFrame=requestAnimationFrame(()=>{
            if(!disposed && request===generation)void invoke('hide_controls_after_reset').catch(console.error);
          });
        });
        return;
      }
      element.dataset.binderVisible='false';
      paintOpening(0);
      await ready;
      if(disposed || request!==generation)return;
      opened=performance.now();physics.reset();draw(opened);
      element.dataset.binderVisible='true';
      try {
        const p=await win.outerPosition();
        if(disposed || request!==generation)return;
        dpr=devicePixelRatio||1;physics.reset(p.x/dpr,p.y/dpr);
      } catch(error) {console.warn('无法初始化挂件位置',error);}
    };
    const register=async()=>{
      const stopVisibility=await listen<boolean>('pet-control-visibility',event=>{void show(event.payload,!event.payload);});
      if(disposed){stopVisibility();return;}cleanups.push(stopVisibility);
      const stopMoved=await win.onMoved(event=>{
        if(!visible)return;
        const ratio=devicePixelRatio||1;
        if(ratio!==dpr){dpr=ratio;physics.reset(event.payload.x/ratio,event.payload.y/ratio);}
        else physics.move(event.payload.x/ratio,event.payload.y/ratio);
      });
      if(disposed){stopMoved();return;}cleanups.push(stopMoved);
      const revision=generation;
      const initial=await win.isVisible();
      if(!disposed && revision===generation)await show(initial);
    };
    void register().catch(error=>console.error('挂件窗口事件注册失败',error));
    const change=()=>{if(visible){cancelAnimationFrame(frame);last=0;draw(performance.now());}};
    reduced.addEventListener('change',change);
    return ()=>{disposed=true;generation++;stopTheme();cancelAnimationFrame(frame);cancelAnimationFrame(hideFrame);cleanups.forEach(stop=>stop());reduced.removeEventListener('change',change);};
  },[root, revision]);
}
