// Node built-ins, typed locally: the project doesn't include @types/node
// (it would change timer types for the React Native code).
declare const __dirname: string;
type Fs = {
  readdirSync(path: string): string[];
  readFileSync(path: string, encoding: 'utf8'): string;
  statSync(path: string): { isDirectory(): boolean };
};
type Path = {
  join(...parts: string[]): string;
  relative(from: string, to: string): string;
};
const { readdirSync, readFileSync, statSync } = require('fs') as Fs;
const { join, relative } = require('path') as Path;

// react-native-reanimated is an optional peer dependency: only the
// 'react-native-gaze/reanimated' entry point may import it, or apps without
// it would fail to bundle.
const SRC = join(__dirname, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return name === '__tests__' || name === 'reanimated'
        ? []
        : sourceFiles(path);
    }
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe('optional Reanimated', () => {
  it('is imported only by src/reanimated', () => {
    const offenders = sourceFiles(SRC)
      .filter((file) =>
        readFileSync(file, 'utf8').includes('react-native-reanimated')
      )
      .map((file) => relative(SRC, file));
    expect(offenders).toEqual([]);
  });

  it('is an optional peer dependency', () => {
    const pkg = require('../../package.json');
    expect(pkg.peerDependencies['react-native-reanimated']).toBeDefined();
    expect(pkg.peerDependenciesMeta['react-native-reanimated'].optional).toBe(
      true
    );
    expect(pkg.exports['./reanimated']).toBeDefined();
  });
});
