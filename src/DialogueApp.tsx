import { useEffect, useState, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { emitTo } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { CONTROL_ACTION, CONTROL_STATE, usePetEvent, type ControlState } from './petControls';
import { GameDialogue } from './GameDialogue';
import './PetApp.css';
import { useControlsHitTest } from './useControlsHitTest';
import { startWindowDrag } from './windowDrag';

export function DialogueApp() {
  const hitRoot=useRef<HTMLElement>(null);
  useControlsHitTest(hitRoot, true);
  const [state, setState] = useState<ControlState | null>(null);
  usePetEvent<ControlState>(CONTROL_STATE, setState,
    () => emitTo('main', CONTROL_ACTION, { type: 'sync' }));
  const dialogue = state?.dialogue;
  useEffect(() => {
    if (!state) return;
    void invoke('set_dialogue_visible', { visible: !!dialogue })
      .catch(error => console.error('对话窗口显示失败:', error));
  }, [!!state, dialogue?.revision, dialogue?.name, dialogue?.text]);
  useEffect(() => {
    if (!state) return;
    void getCurrentWindow().setAlwaysOnTop(state.alwaysOnTop)
      .catch(error => console.error('对话窗口置顶失败:', error));
  }, [!!state, state?.alwaysOnTop]);
  return <main ref={hitRoot} className="pet-dialogue-window">
    {dialogue && <GameDialogue name={dialogue.name} text={dialogue.text} revision={dialogue.revision} onPointerDown={event => {
      startWindowDrag(event, console.error, true);
    }} />}
  </main>;
}
