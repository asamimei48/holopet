import { useEffect, type RefObject } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { hasDirectPointer } from './pointerInput';

// Poll globally: mouseenter cannot restore a window that already passes input
// through. DOM hit testing respects the opening transforms and rounded corners.
export function useControlsHitTest(root: RefObject<HTMLElement | null>, spriteAlpha=false) {
  useEffect(() => {
    let stopped=false, timer=0, last:boolean|undefined;
    const tick=async()=>{
      try {
        const cursor=await invoke<{x:number;y:number;visible:boolean;pressed:boolean}>('controls_cursor');
        if(stopped || !cursor)return;
        if(cursor.visible && !cursor.pressed && !hasDirectPointer()){
          const hit=document.elementFromPoint(cursor.x,cursor.y);
          const style=root.current ? getComputedStyle(root.current) : null;
          let inside=!!hit && !!root.current?.contains(hit) &&
            style?.visibility==='visible' && Number(style.opacity)>0.05;
          if(spriteAlpha && root.current){
            inside=false;
            const section=root.current.querySelector('.pet-dialogue');
            if(section && getComputedStyle(section).visibility!=='hidden' && Number(getComputedStyle(section).opacity)>.05){
              for(const canvas of section.querySelectorAll<HTMLCanvasElement>('canvas.pet-dialogue-sprite')){
                const rect=canvas.getBoundingClientRect();
                if(rect.width<=0 || rect.height<=0)continue;
                const x=Math.floor((cursor.x-rect.left)*canvas.width/rect.width);
                const y=Math.floor((cursor.y-rect.top)*canvas.height/rect.height);
                if(x>=0 && y>=0 && x<canvas.width && y<canvas.height &&
                  (canvas.getContext('2d')?.getImageData(x,y,1,1).data[3] ?? 0)>12){inside=true;break;}
              }
            }
          }
          if(inside!==last){
            await invoke('controls_input',{interactive:inside});last=inside;
          }
        }
      } catch(error){console.warn('Control window hit test',error);}
      finally {if(!stopped)timer=window.setTimeout(tick,16);}
    };
    void tick();
    return ()=>{stopped=true;clearTimeout(timer);};
  },[root,spriteAlpha]);
}
