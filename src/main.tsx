import React from 'react';
import ReactDOM from 'react-dom/client';
import { PetApp } from './PetApp';
import { ControlsApp } from './ControlsApp';
import { DialogueApp } from './DialogueApp';
import { GameButtonMotion } from './GameButtonMotion';
import { GameButtonSkins } from './GameButtonSkins';
import { TabSkin } from './TabSkin';
import { FloatingControls } from './FloatingControls';
import { AdvancedCombinationEditor } from './AdvancedCombinationEditor';

import { initializeThemes } from './theme';
import { PointerInput } from './pointerInput';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <PointerInput />
    <GameButtonMotion />
    <GameButtonSkins />
    <TabSkin />
    {new URLSearchParams(window.location.search).has('advanced-editor') ? <AdvancedCombinationEditor /> :
      new URLSearchParams(window.location.search).has('controls') ? <ControlsApp /> :
      new URLSearchParams(window.location.search).has('dialogue') ? <DialogueApp /> :
      new URLSearchParams(window.location.search).has('floating') ? <FloatingControls /> :
      <PetApp />}
  </React.StrictMode>
);

// Render immediately with the bundled fallback theme. Theme IPC can be slow
// while several WebViews initialize, and must not leave every UI window blank.
void initializeThemes().catch(console.error);
