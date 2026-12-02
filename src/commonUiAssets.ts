// Shared UI media is embedded in the application module in dev and release.
// It must not depend on the selected character, disk theme or origin root paths.
import tapSource from '../assets-source/common-ui/se_sys_cmn_pkg-tap.wav?inline';
import backSource from '../assets-source/common-ui/se_sys_cmn_pkg-back.wav?inline';
import circle from '../assets-source/common-ui/ui_9030_img_loading_circle.png?inline';
import polygon from '../assets-source/common-ui/ui_9030_img_loading_polygon.png?inline';
import shadow from '../assets-source/common-ui/ui_9030_img_shadow_loading_polygon.png?inline';

// Do not pass a data:audio URL directly to the release WebView. Convert the
// build-time inline bytes into an object URL once; both dev and packaged
// windows then receive an ordinary local Blob URL.
function audioObjectUrl(source: string): string {
  if (!source.startsWith('data:')) return source;
  const comma = source.indexOf(',');
  if (comma < 0) return source;
  const header = source.slice(0, comma);
  const encoded = source.slice(comma + 1);
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  const mime = header.match(/^data:([^;]+)/)?.[1] || 'audio/wav';
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}

const tap = audioObjectUrl(tapSource);
const back = audioObjectUrl(backSource);

export const commonUiAssets = Object.freeze({ tap, back, tapSource, backSource, circle, polygon, shadow });
