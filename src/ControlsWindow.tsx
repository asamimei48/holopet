import { useLayoutEffect, useRef, type ReactNode, type PointerEvent } from 'react';
import { GameWaveHeader } from './GameWaveHeader';
import { themeDerived, useTheme } from './theme';
import { BinderCharms } from './BinderCharms';
import { useBinderMotion } from './useBinderMotion';
import { useControlsHitTest } from './useControlsHitTest';
import { startWindowDrag } from './windowDrag';

// This shell is separate from the scroller: the binder, charm and drag header
// remain reachable even while the menu is scrolled to the bottom.
export function ControlsWindow({ children, onError, footer, pageKey, characterPage = false, topContent, onBack }: {
  children: ReactNode; onError: (error: string) => void; footer?: ReactNode; pageKey?: string; characterPage?: boolean; topContent?: ReactNode; onBack?: () => void;
}) {
  useTheme();
  const rootRef=useRef<HTMLDivElement>(null);
  useBinderMotion(rootRef);
  useControlsHitTest(rootRef);
  const scrollRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const syncFade = () => {
    const scroll = scrollRef.current, content = contentRef.current;
    if (!scroll || !content) return;
    // Anchor the content mask to the viewport while its element scrolls.
    // The native scrollbar is outside this element and remains unmasked.
    content.style.setProperty('--scroll-offset', `${scroll.scrollTop}px`);
    content.style.setProperty('--scroll-viewport-height', `${scroll.clientHeight}px`);
  };
  useLayoutEffect(() => {
    const observer = new ResizeObserver(syncFade);
    observer.observe(scrollRef.current!);
    observer.observe(contentRef.current!);
    syncFade();
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    syncFade();
  }, [pageKey]);
  const drag = (event: PointerEvent) => startWindowDrag(event, onError);
  return <div ref={rootRef} className={`pet-binder-window${footer ? ' has-navigation' : ''}`} data-binder-visible="false" data-page-key={pageKey} onPointerDown={event => {
    if (event.pointerType === 'mouse' && event.target === event.currentTarget) drag(event);
  }}>
    <div className="pet-binder-content-size-root">
      <div className="pet-binder-spine-motion">
        <img className="pet-binder-art" src={themeDerived('binder-spine.png')} alt="" aria-hidden="true" draggable={false} />
      </div>
      <div className="pet-binder-background-motion">
        <img className="pet-binder-art" src={themeDerived('binder-frame.png')} alt="" aria-hidden="true" draggable={false} />
        <div className="pet-binder-spine-hit" onPointerDown={drag} />
      </div>
      <div className="pet-binder-content-motion">
        <div className="pet-binder-page" onPointerDown={event=>{if(event.pointerType==='mouse' && event.target===event.currentTarget)drag(event);}}>
          <img className="pet-binder-inner-art" src={themeDerived('binder-inner.png')} alt="" aria-hidden="true" draggable={false} />
          <div className="pet-binder-background-scroll" aria-hidden="true" />
          <div className="pet-binder-header" onPointerDown={event => {
            if (event.button !== 0) return;
            drag(event);
          }}><GameWaveHeader characterPage={characterPage} /></div>
          <main ref={scrollRef} className="pet-controls-window" tabIndex={0} aria-label="角色控制选项" onScroll={syncFade}
            onPointerDown={event => {
              if (event.pointerType === 'mouse' && (event.target === event.currentTarget || event.target === contentRef.current)) drag(event);
            }}>
            <div ref={contentRef} className="pet-controls-content">{children}</div>
          </main>
          {footer}
        </div>
        {topContent && <div className="pet-binder-top-content">{topContent}</div>}
      </div>
      <div className="pet-binder-fixtures-motion">
        <img className="pet-binder-art pet-binder-foreground" src={themeDerived('binder-foreground.png')} alt="" aria-hidden="true" draggable={false} />
        <BinderCharms />
      </div>
      {onBack && <button className="pet-binder-back-button" type="button" aria-label="戻る" onClick={onBack}>
        <span className="pet-binder-back-arrow" aria-hidden="true" />
      </button>}
    </div>
  </div>;
}
