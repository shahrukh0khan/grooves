/**
 * Tiny waveform data-URL thumbnails for side-pane rows (library / session).
 * FreeSound uses remote images; local kits use AudioBuffers from the sample cache.
 */

const cache = new Map();

const themeWaveColor = () => {
  const root = document.querySelector('.app') || document.documentElement;
  return getComputedStyle(root).getPropertyValue('--app-text-muted').trim() || '#888';
};

/**
 * @param {string} key cache key (e.g. samples.key(kit, file))
 * @param {AudioBuffer | null | undefined} buffer
 * @param {{ width?: number, height?: number }} [opts]
 * @returns {string} data URL or ''
 */
export const waveThumbUrl = (key, buffer, { width = 64, height = 32 } = {}) => {
  if (!key || !buffer) return '';
  const color = themeWaveColor();
  const cacheKey = `${key}|${width}x${height}|${color}`;
  const hit = cache.get(cacheKey);
  if (hit) return hit;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = color;

  const data = buffer.getChannelData(0);
  const step = Math.max(1, Math.ceil(data.length / width));
  const mid = height / 2;

  for (let x = 0; x < width; x++) {
    let min = 1;
    let max = -1;
    const start = x * step;
    for (let i = 0; i < step && start + i < data.length; i++) {
      const v = data[start + i];
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const y1 = (1 + min) * mid;
    const y2 = (1 + max) * mid;
    ctx.fillRect(x, y1, 1, Math.max(1, y2 - y1));
  }

  const url = canvas.toDataURL('image/png');
  cache.set(cacheKey, url);
  return url;
};
