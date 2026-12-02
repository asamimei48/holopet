import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { emitTo } from '@tauri-apps/api/event';
import { getCurrentWindow, PhysicalPosition } from '@tauri-apps/api/window';
import { CONTROL_ACTION, CONTROL_STATE, CONTROL_VISIBILITY, usePetEvent, type ControlState } from './petControls';
import './PetApp.css';
import { startWindowDrag } from './windowDrag';

export function FloatingControls() {
  const [expanded, setExpanded] = useState(false);
  const [, setStatus] = useState('');
  usePetEvent<boolean>(CONTROL_VISIBILITY, setExpanded);
  usePetEvent<ControlState>(CONTROL_STATE, state => setStatus(state.statusMessage), async () => {
    await invoke('show_floating_controls');
    await emitTo('main', CONTROL_ACTION, { type: 'sync' });
  });
  return <div className="pet-menu-anchor pet-floating-window">
    <button className={`pet-orb ${expanded ? 'open' : ''}`}
      onClick={() => { void invoke<boolean>('toggle_controls').then(setExpanded).catch(error => setStatus(String(error))); }}
      aria-label={expanded ? '收起桌宠菜单' : '打开桌宠菜单'} aria-expanded={expanded} />
    <button className="pet-orb pet-orb-move" aria-label="移动按钮位置"
      onPointerDown={event => {
        startWindowDrag(event, setStatus, true);
      }}
      onKeyDown={event => {
        const steps: Record<string, [number, number]> = {
          ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10],
        };
        const step = steps[event.key];
        if (!step) return;
        event.preventDefault();
        void (async () => {
          const win = getCurrentWindow();
          const position = await win.outerPosition(), ratio = await win.scaleFactor();
          await win.setPosition(new PhysicalPosition(position.x + step[0] * ratio, position.y + step[1] * ratio));
        })().catch(error => setStatus(String(error)));
      }} />
  </div>;
}
