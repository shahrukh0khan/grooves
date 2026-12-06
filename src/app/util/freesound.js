/**
 * Freesound.org API v2 text search — same shape as xAmplR
 * (`music/xAmplR/src/js/services/samples.js`).
 */

import { context, samples } from '../services/audio';
import { SAMPLES_SECTION } from './library';

const FS_SEARCH_URL = 'https://freesound.org/apiv2/search/text/';

/** Kit folder name under library `samples` / `loops` for imported FreeSound hits. */
export const FREESOUND_KIT = 'freesound';

const withParams = (url, params) => `${url}?${new URLSearchParams(params).toString()}`;

/** Parcel inlines `process.env.FS_TOKEN` at build time. */
export const freesoundToken = () => {
  try {
    return process.env.FS_TOKEN || '';
  } catch (_) {
    return '';
  }
};

export const mapFreesoundResult = (r) => ({
  id: r.id,
  name: r.name,
  author: r.username,
  sound: r.previews?.['preview-hq-ogg'] || r.previews?.['preview-hq-mp3'] || '',
  image: r.images?.waveform_m || r.images?.spectral_m || '',
  license: r.license || '',
  duration: r.duration,
});

/** Stable library leaf name for a FreeSound result. */
export const freesoundSampleName = (sample) => {
  const base = String(sample?.name || 'sample')
    .replace(/[^\w.-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48);
  return `${sample?.id ?? 'fs'}-${base || 'sample'}`;
};

/**
 * Ensure `freesound` kit lists `sampleName` under the given library section.
 * @param {object} library
 * @param {string} section `samples` | `loops`
 * @param {string} sampleName
 */
export const ensureFreesoundInLibrary = (library, section, sampleName) => {
  const sec = section === 'loops' ? 'loops' : SAMPLES_SECTION;
  const kits = library?.kits ?? {};
  const sectionTree = { ...(kits[sec] ?? {}) };
  const list = [...(sectionTree[FREESOUND_KIT] ?? [])];
  if (sampleName && !list.includes(sampleName)) list.push(sampleName);
  sectionTree[FREESOUND_KIT] = list;
  return {
    ...library,
    kits: {
      ...kits,
      [sec]: sectionTree,
    },
  };
};

/**
 * Fetch + decode a FreeSound preview into the sample cache (idempotent).
 * @returns {Promise<{ kit: string, sample: string, buffer: AudioBuffer }>}
 */
export const loadFreesoundIntoCache = async (sample) => {
  if (!sample?.sound) {
    throw new Error('No FreeSound preview URL');
  }
  const name = freesoundSampleName(sample);
  const key = samples.key(FREESOUND_KIT, name);
  let buffer = samples.get(key);
  if (!buffer) {
    const res = await fetch(sample.sound);
    if (!res.ok) {
      throw new Error(`FreeSound preview HTTP ${res.status}`);
    }
    const raw = await res.arrayBuffer();
    buffer = await context.decodeAudioData(raw.slice(0));
    samples.set(key, buffer);
  }
  return { kit: FREESOUND_KIT, sample: name, buffer };
};

/**
 * @param {{ pattern: string, page?: number, limit?: number }} query
 * @returns {Promise<object[]>}
 */
export const searchFreesound = async ({ pattern, page = 1, limit = 12 }) => {
  const token = freesoundToken();
  if (!token) {
    throw new Error('Missing FS_TOKEN — set it in the environment for Parcel');
  }
  const q = String(pattern ?? '').trim();
  if (!q) {
    throw new Error('Enter a search query');
  }
  const res = await fetch(
    withParams(FS_SEARCH_URL, {
      token,
      query: q,
      fields: 'id,name,username,license,duration,images,previews',
      page: String(page),
      page_size: String(limit),
    }),
  );
  if (!res.ok) {
    throw new Error(`Freesound HTTP ${res.status}`);
  }
  const data = await res.json();
  return (data.results || []).map(mapFreesoundResult);
};
