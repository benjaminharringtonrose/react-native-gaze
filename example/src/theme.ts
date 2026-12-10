// The docs site's look (VitePress default theme, dark mode, with the
// project's purple-to-teal brand from docs/.vitepress/theme/custom.css),
// so the example app and https://benjaminharringtonrose.github.io/react-native-gaze/
// read as one product. Dark by default; the example has a light mode too.

import { createContext, useContext } from 'react';

const dark = {
  scheme: 'dark' as 'dark' | 'light',
  statusBar: 'light-content' as 'light-content' | 'dark-content',
  scrollIndicator: 'white' as 'white' | 'black',
  /** The gaze pointer and calibration dots: the brand teal, half see-through. */
  pointer: 'rgba(47, 212, 195, 0.75)',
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

export type Palette = typeof dark;

/**
 * Light mode: the docs site's light theme. Mostly white, so the screen lights
 * the face, which helps the camera in a dim room. Calibration screens are
 * pure white for the same reason.
 */
const light: Palette = {
  scheme: 'light',
  statusBar: 'dark-content',
  scrollIndicator: 'black',
  pointer: 'rgba(15, 150, 136, 0.8)',

  bg: '#ffffff',
  bgAlt: '#ffffff',
  bgSoft: '#f1f1f4',
  bgMute: '#e3e3e8',
  divider: '#e2e2e3',
  border: '#c2c2c4',

  text1: '#3c3c43',
  text2: '#67676c',
  text3: '#929295',

  brand1: '#6a4ae0',
  brand2: '#7f60ff',
  brand3: '#7255f0',
  brandSoft: 'rgba(127, 96, 255, 0.14)',
  teal: '#0f9688',

  green: '#18794e',
  greenSoft: 'rgba(16, 185, 129, 0.14)',
  yellow: '#915930',
  yellowSoft: 'rgba(234, 179, 8, 0.16)',
  red: '#b8272c',
  redSoft: 'rgba(244, 63, 94, 0.14)',

  white: '#ffffff',
};

export const palettes = { dark, light };

const ThemeContext = createContext<Palette>(dark);
export const ThemeProvider = ThemeContext.Provider;

/** The current palette (dark unless the app turned on light mode). */
export function useColors(): Palette {
  return useContext(ThemeContext);
}

/**
 * A stylesheet that follows the theme: `const useStyles = themedStyles((c) =>
 * StyleSheet.create({...}))`, then `const styles = useStyles()` in a
 * component. Built once per palette.
 */
export function themedStyles<T>(make: (colors: Palette) => T): () => T {
  const cache = new Map<Palette, T>();
  return function useThemedStyles() {
    const colors = useColors();
    let styles = cache.get(colors);
    if (!styles) {
      styles = make(colors);
      cache.set(colors, styles);
    }
    return styles;
  };
}

/** The hero gradient of the docs home page. */
export const brandGradient = 'linear-gradient(120deg, #8b6dff 20%, #2fd4c3)';

export const mono = 'Menlo';

export const radius = { sm: 8, md: 12, pill: 20 };

export const DOCS_URL =
  'https://benjaminharringtonrose.github.io/react-native-gaze/';
export const REPO_URL =
  'https://github.com/benjaminharringtonrose/react-native-gaze';
