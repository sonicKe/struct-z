const COLOR_NAMES = Object.freeze({
  black: '#000000',
  white: '#FFFFFF',
  silver: '#C0C0C0',
  gray: '#808080',
  lightgray: '#D3D3D3',
  darkgray: '#A9A9A9',
  red: '#FF0000',
  darkred: '#8B0000',
  coral: '#FF7F50',
  salmon: '#FA8072',
  tomato: '#FF6347',
  orange: '#FFA500',
  darkorange: '#FF8C00',
  gold: '#FFD700',
  yellow: '#FFFF00',
  khaki: '#F0E68C',
  olive: '#808000',
  lime: '#00FF00',
  lightgreen: '#90EE90',
  green: '#008000',
  darkgreen: '#006400',
  forestgreen: '#228B22',
  seagreen: '#2E8B57',
  teal: '#008080',
  turquoise: '#40E0D0',
  cyan: '#00FFFF',
  skyblue: '#87CEEB',
  lightblue: '#ADD8E6',
  steelblue: '#4682B4',
  royalblue: '#4169E1',
  blue: '#0000FF',
  navy: '#000080',
  midnightblue: '#191970',
  indigo: '#4B0082',
  purple: '#800080',
  violet: '#EE82EE',
  plum: '#DDA0DD',
  magenta: '#FF00FF',
  pink: '#FFC0CB',
  hotpink: '#FF69B4',
  deeppink: '#FF1493',
  brown: '#A52A2A',
  chocolate: '#D2691E',
  tan: '#D2B48C',
  beige: '#F5F5DC',
  ivory: '#FFFFF0',
  wheat: '#F5DEB3',
  lavender: '#E6E6FA',
});

const COLOR_ALIASES = Object.freeze({
  aqua: 'cyan',
  fuchsia: 'magenta',
  grey: 'gray',
  lightgrey: 'lightgray',
  darkgrey: 'darkgray',
});

const KEY_BY_HEX = new Map();
for (const [name, hex] of Object.entries(COLOR_NAMES)) {
  if (!KEY_BY_HEX.has(hex)) KEY_BY_HEX.set(hex, name);
}


export const COLOR_NAME_OPTIONS = Object.freeze(Object.keys(COLOR_NAMES));

export const COMMON_COLORS = Object.freeze([
  '#E15632',
  '#D8A23B',
  '#2E5B4C',
  '#5F7392',
  '#B88B7A',
  '#24271F',
  '#D8CBB4',
  '#7B9272',
  '#000000',
  '#FFFFFF',
  '#808080',
  '#FF0000',
  '#FFA500',
  '#FFD700',
  '#FFFF00',
  '#00FF00',
  '#008000',
  '#00FFFF',
  '#ADD8E6',
  '#0000FF',
  '#000080',
  '#800080',
  '#FF00FF',
  '#FFC0CB',
  '#A52A2A',
  '#F5F5DC',
]);


function colorKey(value) {
  return String(value || '').trim().toLowerCase().replaceAll(/[\s_-]+/g, '');
}


export function normalizeColor(value, fallback = null) {
  const raw = String(value || '').trim();
  if (!raw) return fallback;

  if (/^#[0-9a-f]{3}$/i.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`.toUpperCase();
  }
  if (/^#[0-9a-f]{6}$/i.test(raw)) {
    return raw.toUpperCase();
  }

  const key = colorKey(raw);
  const canonical = COLOR_ALIASES[key] || key;
  return COLOR_NAMES[canonical] || fallback;
}


export function colorLabel(value) {
  const hex = normalizeColor(value);
  if (!hex) return String(value || '');
  const name = KEY_BY_HEX.get(hex);
  return name ? `${name} · ${hex}` : hex;
}
