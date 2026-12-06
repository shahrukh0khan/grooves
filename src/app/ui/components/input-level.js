import { div } from 'iblokz-snabbdom-helpers';
import { getInputLevel } from '../../services/audio';

/** Map linear peak to fill width; soft-knee above ~0.7 so clip is visible. */
const levelToPct = (level) => {
  const n = Math.max(0, Number(level) || 0);
  if (n <= 0) return 0;
  // Approximate dBFS curve so quiet signal still moves the bar a bit.
  const db = 20 * Math.log10(n);
  const pct = ((db + 48) / 48) * 100;
  return Math.max(0, Math.min(100, pct));
};

/**
 * Live input level bar (reads analyser each RAF via getInputLevel).
 * @param {string} [className]
 */
export default (className = '') => {
  const level = getInputLevel();
  const pct = levelToPct(level);
  const hot = level >= 0.89;
  const mods = ['.input-level', className].filter(Boolean).join('');
  return div(
    mods,
    {
      class: { hot, live: pct > 0 },
      props: {
        role: 'meter',
        'aria-label': 'Input level',
        'aria-valuemin': 0,
        'aria-valuemax': 100,
        'aria-valuenow': Math.round(pct),
      },
    },
    [
      div('.input-level-track', [
        div('.input-level-fill', {
          style: { width: `${pct}%` },
        }),
      ]),
    ],
  );
};
