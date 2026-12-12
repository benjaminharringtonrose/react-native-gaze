import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitepress';

// The library's version, for the nav bar; read so it never goes stale.
const { version } = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8')
) as { version: string };

const repo = 'https://github.com/benjaminharringtonrose/react-native-gaze';

export default defineConfig({
  title: 'react-native-gaze',
  description:
    'On-device eye gaze tracking for React Native. ARKit on iOS, MediaPipe on Android. TurboModule with CocoaPods and Swift Package Manager support.',
  base: '/react-native-gaze/',
  lang: 'en-US',
  cleanUrls: true,
  lastUpdated: true,
  appearance: true,

  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/react-native-gaze/logo.svg' }],
    ['meta', { name: 'theme-color', content: '#6d4aff' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:title', content: 'react-native-gaze' }],
    [
      'meta',
      {
        property: 'og:description',
        content: 'On-device eye gaze tracking for React Native.',
      },
    ],
  ],

  themeConfig: {
    logo: '/logo.svg',
    siteTitle: 'react-native-gaze',

    nav: [
      { text: 'Guide', link: '/guide/introduction', activeMatch: '/guide/' },
      { text: 'API', link: '/api/', activeMatch: '/api/' },
      { text: 'How it works', link: '/guide/how-it-works' },
      {
        text: version,
        items: [
          { text: 'Roadmap', link: '/roadmap' },
          { text: 'Contributing', link: '/contributing' },
          { text: 'Releases', link: `${repo}/releases` },
        ],
      },
    ],

    sidebar: {
      '/guide/': [
        {
          text: 'Introduction',
          items: [
            { text: 'What is react-native-gaze?', link: '/guide/introduction' },
            { text: 'Getting started', link: '/guide/getting-started' },
            { text: 'Installation', link: '/guide/installation' },
            { text: 'Platform support', link: '/guide/platform-support' },
          ],
        },
        {
          text: 'Guides',
          items: [
            { text: 'Tracking gaze', link: '/guide/tracking' },
            { text: 'Calibration', link: '/guide/calibration' },
            { text: 'Saving calibrations', link: '/guide/persistence' },
            { text: 'Gaze targets', link: '/guide/gaze-targets' },
            { text: 'Dwell selection', link: '/guide/dwell-selection' },
            { text: 'Animations & performance', link: '/guide/performance' },
            { text: 'Designing for gaze', link: '/guide/design' },
          ],
        },
        {
          text: 'Background',
          items: [
            { text: 'How it works', link: '/guide/how-it-works' },
            { text: 'Privacy', link: '/guide/privacy' },
            { text: 'Troubleshooting', link: '/guide/troubleshooting' },
          ],
        },
      ],
      '/api/': [
        {
          text: 'API reference',
          items: [
            { text: 'Overview', link: '/api/' },
            { text: 'useGaze', link: '/api/use-gaze' },
            { text: 'useGazeAnimated', link: '/api/use-gaze-animated' },
            { text: 'Reanimated', link: '/api/reanimated' },
            { text: 'GazeCalibrationView', link: '/api/gaze-calibration-view' },
            { text: 'GazeCalibration', link: '/api/gaze-calibration' },
            { text: 'ScreenCorrection', link: '/api/screen-correction' },
            { text: 'Gaze', link: '/api/gaze' },
            { text: 'GazeFilter', link: '/api/gaze-filter' },
            { text: 'GazePointer', link: '/api/gaze-pointer' },
            { text: 'GazeTarget', link: '/api/gaze-target' },
            { text: 'Types & errors', link: '/api/types' },
          ],
        },
      ],
    },

    socialLinks: [{ icon: 'github', link: repo }],

    editLink: {
      pattern: `${repo}/edit/main/docs/:path`,
      text: 'Edit this page on GitHub',
    },

    search: { provider: 'local' },

    outline: { level: [2, 3] },

    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © 2026 benjaminharringtonrose and contributors',
    },
  },
});
