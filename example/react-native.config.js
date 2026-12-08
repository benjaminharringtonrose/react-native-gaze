const path = require('path');
const pkg = require('../package.json');

module.exports = {
  project: {
    ios: {
      // Swift Package Manager only: never run `pod install`
      // (ios/Podfile is a placeholder the CLI needs to find the project).
      automaticPodsInstallation: false,
    },
  },
  dependencies: {
    [pkg.name]: {
      root: path.join(__dirname, '..'),
      platforms: {
        // Codegen script incorrectly fails without this
        // So we explicitly specify the platforms with empty object
        ios: {},
        android: {},
      },
    },
  },
};
