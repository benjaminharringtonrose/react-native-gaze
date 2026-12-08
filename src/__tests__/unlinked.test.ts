jest.mock('../NativeGaze', () => ({ __esModule: true, default: null }));

import { Gaze } from '../Gaze';

describe('Gaze without the native module', () => {
  it('reports unsupported instead of throwing', async () => {
    expect(Gaze.isSupported()).toBe(false);
    expect(Gaze.getCameraPermissionStatus()).toBe('denied');
    await expect(Gaze.start()).rejects.toThrow(/not linked/);
    expect(() => Gaze.addSampleListener(() => {}).remove()).not.toThrow();
  });
});
