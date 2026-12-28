import { MAX_ICON_BYTES } from './types';

export const ICON_FILE_MESSAGE = 'Choose an .svg icon file up to 256 KB.';

export class IconFileError extends Error {
  constructor() {
    super(ICON_FILE_MESSAGE);
    this.name = 'IconFileError';
  }
}

// Uploaded SVGs are rendered inside <img>, so scripts cannot run; these checks reject them before they are stored.
const UNSAFE_TAG =
  /<\s*(?:[a-z][\w.-]*:)?(script|foreignobject|iframe|object|embed|audio|video|animate(?:color|motion|transform)?|set)\b/i;
const EVENT_HANDLER = /(?:[\s/])on[a-z]+\s*=/i;
const UNSAFE_PROTOCOL = /(?:javascript|vbscript)\s*:|data\s*:\s*text\/html/i;
const UNSAFE_CSS = /@import|expression\s*\(/i;
const HREF_REF = /\b(?:xlink:href|href)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const URL_REF = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi;
const DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp)[;,]/i;

function isAllowedRef(value: string): boolean {
  const ref = value.trim();
  return ref.startsWith('#') || DATA_IMAGE.test(ref);
}

function stripProlog(svg: string): string {
  return svg
    .replace(/^\uFEFF/, '')
    .replace(/^\s*<\?xml[\s\S]*?\?>\s*/i, '')
    .replace(/^(?:<!--[\s\S]*?-->\s*)*/, '')
    .trim();
}

export function isSafeSvgIcon(svg: unknown): svg is string {
  if (typeof svg !== 'string' || svg.length === 0 || svg.length > MAX_ICON_BYTES) return false;
  const text = svg.replace(/^\uFEFF/, '').trim();
  if (!/^<svg(?:\s|>)/i.test(stripProlog(text))) return false;
  if (!/(?:<\/svg\s*>|\/>)$/i.test(text)) return false;
  if (/<!\s*(?:doctype|entity)/i.test(text)) return false;
  if (UNSAFE_TAG.test(text) || EVENT_HANDLER.test(text) || UNSAFE_PROTOCOL.test(text) || UNSAFE_CSS.test(text)) {
    return false;
  }
  for (const match of text.matchAll(HREF_REF)) {
    if (!isAllowedRef(match[1] ?? match[2] ?? '')) return false;
  }
  for (const match of text.matchAll(URL_REF)) {
    if (!isAllowedRef(match[1] ?? match[2] ?? match[3] ?? '')) return false;
  }
  return true;
}

export function normalizeSvgIcon(svg: string): string {
  const trimmed = svg.replace(/^\uFEFF/, '').trim();
  const openTag = trimmed.match(/<svg\b[^>]*>/i)?.[0];
  if (!openTag || /\sxmlns\s*=/i.test(openTag)) return trimmed;
  return trimmed.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
}

export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export async function readIconFile(file: File): Promise<string> {
  if (!file.name.toLowerCase().endsWith('.svg') || file.size > MAX_ICON_BYTES) throw new IconFileError();
  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new IconFileError();
  }
  if (!isSafeSvgIcon(text)) throw new IconFileError();
  return normalizeSvgIcon(text);
}
