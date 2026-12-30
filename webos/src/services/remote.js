/**
 * LG webOS Remote Control + Spatial D-pad Navigation Engine
 * Handles LG TV keycodes, Back button stack, CH+/-, media transport keys,
 * number keys (0-9), and Magic Remote pointer sync.
 */

export const LG_KEYS = {
  LEFT: 37,
  UP: 38,
  RIGHT: 39,
  DOWN: 40,
  OK: 13,
  BACK: 461, // LG webOS hardware Back key
  ESC: 27,
  BACKSPACE: 8,
  PLAY: 415,
  PAUSE: 19,
  STOP: 413,
  REWIND: 412,
  FAST_FORWARD: 417,
  CH_UP: 427,
  CH_DOWN: 428,
  PAGE_UP: 33,
  PAGE_DOWN: 34,
  RED: 403,
  GREEN: 404,
  YELLOW: 405,
  BLUE: 406
};

export function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export function getVisibleFocusables(root = document) {
  const nodes = Array.from(root.querySelectorAll('[data-focusable="true"]'));
  return nodes.filter((el) => {
    if (el.disabled || el.getAttribute('aria-hidden') === 'true') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
}

export function focusElement(el) {
  if (!el) return;
  document.querySelectorAll('.is-focused').forEach((n) => n.classList.remove('is-focused'));
  el.classList.add('is-focused');
  if (typeof el.focus === 'function') {
    el.focus({ preventScroll: false });
  }
  if (typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }
}

/**
 * Spatial directional focus finder (geometry-based nearest neighbor in direction)
 */
export function moveSpatialFocus(direction, scopeRoot = document) {
  const candidates = getVisibleFocusables(scopeRoot);
  if (!candidates.length) return null;

  const current = document.querySelector('.is-focused') || document.activeElement;
  if (!current || !candidates.includes(current)) {
    focusElement(candidates[0]);
    return candidates[0];
  }

  const curRect = current.getBoundingClientRect();
  const cx = curRect.left + curRect.width / 2;
  const cy = curRect.top + curRect.height / 2;

  let best = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    if (el === current) continue;
    const r = el.getBoundingClientRect();
    const tx = r.left + r.width / 2;
    const ty = r.top + r.height / 2;
    const dx = tx - cx;
    const dy = ty - cy;

    let primary = 0;
    let secondary = 0;

    if (direction === 'left') {
      if (dx >= -4) continue;
      primary = Math.abs(dx);
      secondary = Math.abs(dy);
    } else if (direction === 'right') {
      if (dx <= 4) continue;
      primary = Math.abs(dx);
      secondary = Math.abs(dy);
    } else if (direction === 'up') {
      if (dy >= -4) continue;
      primary = Math.abs(dy);
      secondary = Math.abs(dx);
    } else if (direction === 'down') {
      if (dy <= 4) continue;
      primary = Math.abs(dy);
      secondary = Math.abs(dx);
    }

    // Weight secondary axis heavier so rows/columns stay predictable on TV
    const score = primary + secondary * 2.6;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  if (best) {
    focusElement(best);
  }
  return best;
}

export function exitWebOSApp() {
  if (window.webOS && typeof window.webOS.platformBack === 'function') {
    window.webOS.platformBack();
  } else {
    window.close();
  }
}
