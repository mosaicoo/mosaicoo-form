/**
 * Declarative input masks: `0` digit, `A` letter, `S` letter-or-digit,
 * anything else is a literal. Framework-agnostic — renderers apply on
 * keystroke; the raw (unmasked) characters are what gets stored by default.
 */

function accepts(maskChar: string, input: string): boolean {
  if (maskChar === '0') return /\d/.test(input);
  if (maskChar === 'A') return /[A-Za-zÀ-ÿ]/.test(input);
  if (maskChar === 'S') return /[A-Za-z0-9À-ÿ]/.test(input);
  return false;
}

function isSlot(maskChar: string): boolean {
  return maskChar === '0' || maskChar === 'A' || maskChar === 'S';
}

/** Formats raw input through the mask, stopping at the first mismatch. */
export function applyMask(raw: string, mask: string): string {
  let out = '';
  let i = 0;
  for (const maskChar of mask) {
    if (isSlot(maskChar)) {
      while (i < raw.length && !accepts(maskChar, raw[i]!)) i++;
      if (i >= raw.length) break;
      out += raw[i++];
    } else {
      // literals surface as soon as there is content to attach them to
      if (i >= raw.length) break;
      out += maskChar;
    }
  }
  return out;
}

/** Extracts the raw characters (slot positions only) from a masked value. */
export function stripMask(masked: string, mask: string): string {
  let out = '';
  let m = 0;
  for (const ch of masked) {
    while (m < mask.length && !isSlot(mask[m]!) && mask[m] === ch) {
      m++;
      break; // literal consumed; ch itself is the literal
    }
    if (m < mask.length && isSlot(mask[m]!) && accepts(mask[m]!, ch)) {
      out += ch;
      m++;
    }
  }
  return out;
}

/** Convenience: raw → masked → raw normalization used by renderers. */
export function maskValue(
  input: string,
  mask: string,
): { masked: string; raw: string } {
  // accept both raw and already-masked input
  const raw = [...input].filter((ch) => /[A-Za-z0-9À-ÿ]/.test(ch)).join('');
  const masked = applyMask(raw, mask);
  return { masked, raw: stripMask(masked, mask) };
}
