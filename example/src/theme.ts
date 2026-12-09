// The docs site's look (VitePress default theme, dark mode, with the
// project's purple-to-teal brand from docs/.vitepress/theme/custom.css),
// so the example app and https://benjaminharringtonrose.github.io/react-native-gaze/
// read as one product.

export const colors = {
  bg: '#1b1b1f',
  bgAlt: '#161618',
  bgSoft: '#202127',
  bgMute: '#2b2b30',
  divider: '#2e2e32',
  border: '#3c3f44',

  text1: '#dfdfd6',
  text2: '#98989f',
  text3: '#6a6a71',

  brand1: '#a48dff',
  brand2: '#8b6dff',
  brand3: '#7f60ff',
  brandSoft: 'rgba(164, 141, 255, 0.16)',
  teal: '#2fd4c3',

  green: '#3dd68c',
  greenSoft: 'rgba(61, 214, 140, 0.16)',
  yellow: '#f9b44e',
  yellowSoft: 'rgba(249, 180, 78, 0.16)',
  red: '#f66f81',
  redSoft: 'rgba(246, 111, 129, 0.16)',

  white: '#ffffff',
};

/** The hero gradient of the docs home page. */
export const brandGradient = 'linear-gradient(120deg, #8b6dff 20%, #2fd4c3)';

/** The gaze pointer and calibration dots: the brand teal, half see-through. */
export const pointerColor = 'rgba(47, 212, 195, 0.75)';

export const mono = 'Menlo';

export const radius = { sm: 8, md: 12, pill: 20 };

export const DOCS_URL =
  'https://benjaminharringtonrose.github.io/react-native-gaze/';
export const REPO_URL =
  'https://github.com/benjaminharringtonrose/react-native-gaze';
