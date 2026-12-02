// Theme sprites are served through the Tauri asset protocol, which is a different
// origin: drawing one taints the canvas and toDataURL() throws SecurityError.
// Round-trip through fetch() so the bitmap comes from a same-origin blob URL.
const cache = new Map<string, Promise<HTMLImageElement>>();

const decode = (source: string, anonymous: boolean) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  if (anonymous) image.crossOrigin = 'anonymous';
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`图片加载失败: ${source}`));
  image.src = source;
});

async function fetchAsObjectUrl(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return URL.createObjectURL(await response.blob());
}

export function loadAssetImage(url: string) {
  if (!cache.has(url)) {
    cache.set(url, (async () => {
      try {
        const objectUrl = await fetchAsObjectUrl(url);
        try { return await decode(objectUrl, false); }
        finally { URL.revokeObjectURL(objectUrl); }
      } catch {
        // Older or restricted asset servers: retry as a CORS image, then plain.
        return decode(url, true).catch(() => decode(url, false));
      }
    })());
  }
  return cache.get(url)!;
}
