import DefaultTheme from 'vitepress/theme';
import GazeDemo from './GazeDemo.vue';
import './custom.css';

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('GazeDemo', GazeDemo);
  },
};
