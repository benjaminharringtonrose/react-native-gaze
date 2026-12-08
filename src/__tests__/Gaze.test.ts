jest.mock('../NativeGaze', () => ({
  __esModule: true,
  default: {
    isSupported: jest.fn(() => true),
    getCameraPermissionStatus: jest.fn(() => 'weird'),
    requestCameraPermission: jest.fn(async () => 'granted'),
    start: jest.fn(async () => {}),
    stop: jest.fn(async () => {}),
    onGazeSample: jest.fn(() => ({ remove: jest.fn() })),
    onGazeError: jest.fn(() => ({ remove: jest.fn() })),
  },
}));

import { Gaze } from '../Gaze';

const mockNative = jest.requireMock('../NativeGaze').default as {
  start: jest.Mock;
  stop: jest.Mock;
};

beforeEach(() => jest.clearAllMocks());

describe('Gaze', () => {
  it('normalizes unknown permission strings', async () => {
    expect(Gaze.getCameraPermissionStatus()).toBe('undetermined');
    await expect(Gaze.requestCameraPermission()).resolves.toBe('granted');
  });

  it('starts once for several holders and stops after the last release', async () => {
    const a = Gaze.acquire({ maxFrameRate: 20 });
    const b = Gaze.acquire();
    await Promise.all([a.ready, b.ready]);
    expect(mockNative.start).toHaveBeenCalledTimes(1);
    expect(mockNative.start).toHaveBeenCalledWith({ maxFrameRate: 20 });

    a.release();
    a.release(); // idempotent
    expect(mockNative.stop).not.toHaveBeenCalled();
    b.release();
    expect(mockNative.stop).toHaveBeenCalledTimes(1);

    const c = Gaze.acquire();
    await c.ready;
    expect(mockNative.start).toHaveBeenCalledTimes(2);
    c.release();
  });

  it('retries start for the next holder after a failure', async () => {
    mockNative.start.mockRejectedValueOnce(new Error('nope'));
    const a = Gaze.acquire();
    await expect(a.ready).rejects.toThrow('nope');
    const b = Gaze.acquire();
    await b.ready;
    expect(mockNative.start).toHaveBeenCalledTimes(2);
    a.release();
    b.release();
  });
});
