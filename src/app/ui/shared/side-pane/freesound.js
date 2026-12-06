import { div, form, input, button, ul, li, span, a, i } from 'iblokz-snabbdom-helpers';
import { dispatch } from 'iblokz-state';
import {
  setFreesoundError,
  setFreesoundIndex,
  setFreesoundLoading,
  setFreesoundQueryPattern,
  setFreesoundResults,
} from '../../../state/freesound';
import { SAMPLES_SECTION } from '../../../util/library';
import {
  ensureFreesoundInLibrary,
  freesoundSampleName,
  FREESOUND_KIT,
  freesoundToken,
  loadFreesoundIntoCache,
  searchFreesound,
} from '../../../util/freesound';
import { toggleUrlPreview } from '../../../util/side-pane-preview';
import { playButton, waveNode } from './row-media';

const assignFreesound = async (sample, { section, onAssign }) => {
  try {
    const { kit, sample: name } = await loadFreesoundIntoCache(sample);
    dispatch((s) => ({
      ...s,
      library: ensureFreesoundInLibrary(s.library, section, name),
    }));
    onAssign?.(kit, name);
  } catch (err) {
    console.warn('FreeSound assign failed:', err);
    dispatch(setFreesoundError(err?.message || String(err)));
  }
};

const runSearch = async (query, { append = false } = {}) => {
  dispatch(setFreesoundLoading());
  try {
    const list = await searchFreesound(query);
    dispatch(setFreesoundResults({ list, query, append }));
  } catch (err) {
    dispatch(setFreesoundError(err?.message || String(err)));
  }
};

/** Strip creativecommons.org prefix for titles / matching. */
const licensePath = (license) =>
  String(license || '').replace(/^https?:\/\/creativecommons\.org\//i, '');

/**
 * Map a FreeSound license URL to cc-icons class suffixes (xAmplR-style).
 * @returns {string[]} e.g. ['cc', 'by', 'nc']
 */
const licenseIconKeys = (license) => {
  const path = licensePath(license).toLowerCase();
  if (!path) return [];
  if (path.includes('publicdomain/zero') || /\/zero\//.test(path)) {
    return ['cc', 'zero'];
  }
  if (path.includes('sampling')) {
    return ['cc', 'sampling'];
  }
  const m = path.match(/licenses\/([a-z0-9+-]+)\//i);
  if (!m) return ['cc'];
  const code = m[1];
  const keys = ['cc'];
  if (code.includes('by')) keys.push('by');
  if (code.includes('nc')) keys.push('nc');
  if (code.includes('nd')) keys.push('nd');
  if (code.includes('sa')) keys.push('sa');
  return keys;
};

const licenseIcons = (license) =>
  licenseIconKeys(license).map((key) => i(`.cc.cc-${key}`));

const fsPreviewKey = (sample) => (sample?.id != null ? `fs:${sample.id}` : null);

export default (state, { section = SAMPLES_SECTION, isAssigned, onAssign } = {}) => {
  const fs = state.freesound ?? {};
  const query = fs.query ?? { pattern: '', page: 1, limit: 12 };
  const list = fs.list ?? [];
  const hasToken = !!freesoundToken();
  const sec = section === 'loops' ? 'loops' : SAMPLES_SECTION;

  return div('.side-pane-freesound', [
    form(
      '.side-pane-search',
      {
        on: {
          submit: (ev) => {
            ev.preventDefault();
            const pattern = ev.target.elements?.pattern?.value ?? query.pattern ?? '';
            dispatch(setFreesoundQueryPattern(pattern));
            runSearch({ ...query, pattern, page: 1 }, { append: false });
          },
        },
      },
      [
        div('.side-pane-search-field', [
          input({
            props: {
              type: 'search',
              name: 'pattern',
              placeholder: 'Search FreeSound…',
              value: query.pattern || '',
              'aria-label': 'FreeSound search',
              disabled: !hasToken || fs.status === 'loading',
            },
            on: {
              input: (ev) => dispatch(setFreesoundQueryPattern(ev.target.value)),
            },
          }),
          button(
            '.side-pane-search-submit',
            {
              props: {
                type: 'submit',
                title: 'Search',
                'aria-label': 'Search FreeSound',
                disabled: !hasToken || fs.status === 'loading',
              },
            },
            fs.status === 'loading' ? '…' : [i('.fa.fa-search')],
          ),
        ]),
      ],
    ),
    !hasToken
      ? span('.side-pane-hint', 'Set FS_TOKEN in the environment (Parcel) to search FreeSound.')
      : null,
    fs.status === 'error' ? span('.side-pane-error', fs.error || 'Search failed') : null,
    list.length
      ? ul('.list.side-pane-list.freesound-list', [
          ...list.map((sample, index) => {
            const key = fsPreviewKey(sample);
            const leafName = freesoundSampleName(sample);
            const assigned =
              typeof isAssigned === 'function' && isAssigned(FREESOUND_KIT, leafName);
            return li(
              '.item.freesound-item.has-preview',
              {
                class: {
                  selected: fs.index === index,
                  assigned,
                },
                on: {
                  click: () => dispatch(setFreesoundIndex(index)),
                  dblclick: (ev) => {
                    ev.preventDefault();
                    window.getSelection?.()?.removeAllRanges?.();
                    if (!onAssign || !sample.sound) return;
                    assignFreesound(sample, { section: sec, onAssign });
                  },
                },
              },
              [
                waveNode(sample.image || ''),
                span('.body', [
                  span('.name', sample.name),
                  span('.meta', [
                    sample.author ? span('.author', sample.author) : null,
                    sample.duration != null
                      ? span('.duration', `${Number(sample.duration).toFixed(1)}s`)
                      : null,
                    sample.license
                      ? a(
                          '.license',
                          {
                            props: {
                              href: sample.license,
                              target: '_blank',
                              rel: 'noopener noreferrer',
                              title: licensePath(sample.license) || sample.license,
                            },
                            on: {
                              click: (ev) => ev.stopPropagation(),
                            },
                          },
                          licenseIcons(sample.license),
                        )
                      : null,
                  ]),
                ]),
                playButton(state, {
                  key,
                  disabled: !sample.sound,
                  onToggle: () => toggleUrlPreview(key, sample.sound),
                }),
              ],
            );
          }),
          li('.load-more-row', [
            button(
              '.load-more',
              {
                props: {
                  type: 'button',
                  disabled: fs.status === 'loading',
                },
                on: {
                  click: () =>
                    runSearch({ ...query, page: (query.page || 1) + 1 }, { append: true }),
                },
              },
              fs.status === 'loading' ? 'Loading…' : 'Load more…',
            ),
          ]),
        ])
      : hasToken && fs.status === 'idle' && !query.pattern
        ? span('.side-pane-hint', 'Search FreeSound for kicks, loops, vocals…')
        : null,
  ]);
};
