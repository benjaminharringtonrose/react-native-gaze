#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@class RNGazeTracker;

@protocol RNGazeTrackerDelegate <NSObject>
/// Called on the tracker's private queue. Keys match `NativeGazeSample` in
/// src/NativeGaze.ts.
- (void)gazeTracker:(RNGazeTracker *)tracker didOutputSample:(NSDictionary *)sample;
- (void)gazeTracker:(RNGazeTracker *)tracker
    didFailWithCode:(NSString *)code
            message:(NSString *)message;
@end

/// Eye gaze tracking with ARKit face tracking (TrueDepth camera).
///
/// Each frame, the ARKit gaze ray (from the midpoint between the eyes to the
/// face anchor's `lookAtPoint`) is intersected with the plane of the screen,
/// which is the camera's z = 0 plane in portrait view space. The hit point is
/// converted from meters to normalized screen coordinates using an approximate
/// screen density and camera position; per-user calibration in JS removes the
/// remaining error.
@interface RNGazeTracker : NSObject

+ (BOOL)isSupported;

@property (nonatomic, weak, nullable) id<RNGazeTrackerDelegate> delegate;

/// Upper bound on samples per second. ARKit delivers up to 60.
@property (nonatomic, assign) double maxFrameRate;

/// NO (default, "efficient"): pick a camera format no faster than
/// maxFrameRate. YES ("responsive"): keep ARKit's default (fastest) format and
/// drop frames down to maxFrameRate, for lower latency.
@property (nonatomic, assign) BOOL responsive;
/// Attach raw ARKit signals to each sample under "raw" (see RAW_FEATURE_NAMES
/// in src/benchmark.ts for the order). Read on the session queue.
@property (atomic, assign) BOOL includeRaw;
/// Research only: when set at start, write each face frame's eye crops to
/// Documents/eye-crops/<eyeCropFile>.rngeye (see "Eye-crop files" in
/// benchmarks/README.md for the format). nil or empty (default): off.
@property (atomic, copy, nullable) NSString *eyeCropFile;
/// Research only: when set at start, add the iris centre (MediaPipe's
/// iris_landmark network, converted to Core ML and copied to
/// Documents/iris_landmark.mlpackage or .mlmodelc) to the gaze model. Without
/// the model file the ARKit model runs. Each sample's "estimator" says which.
@property (atomic, assign) BOOL irisModel;

@property (nonatomic, readonly) BOOL isRunning;

/// Research (iris model): the 5-dot calibration adjusts the iris model's own
/// weights to the session. `startIrisCalibration` drops recorded frames;
/// between `recordIrisCalibrationAtX:y:` (a normalized screen point the user
/// is looking at) and `pauseIrisCalibration` the iris model's frames are
/// kept for that dot. `solveIrisCalibration` fits and applies the adjustment
/// and returns `{adjustment: 64 numbers, dots: [{x, y, estimateX, estimateY,
/// frames}]}` (each dot's median estimate with the adjusted model), or nil
/// when too little was recorded (nothing changes then).
/// `setIrisCalibration:` applies a saved adjustment (nil or empty: none).
/// The adjustment is kept across start and stop.
- (void)startIrisCalibration;
- (void)recordIrisCalibrationAtX:(double)x y:(double)y;
- (void)pauseIrisCalibration;
- (nullable NSDictionary *)solveIrisCalibration;
- (void)setIrisCalibration:(nullable NSArray<NSNumber *> *)adjustment;

- (void)start;
- (void)stop;

/// Runs `block` on a background queue once the tracker's earlier work (a
/// stop, and closing its eye-crop file) is done, with whether the tracker is
/// still writing an eye-crop file.
- (void)afterPendingWork:(void (^)(BOOL writingEyeCrops))block;

/// Cumulative counters for benchmarking. Keys match `NativeGazeStats` in
/// src/NativeGaze.ts. Safe to call from any thread.
- (NSDictionary *)stats;

/// Device facts for benchmarking. Keys match `NativeGazeDeviceInfo`.
/// Call on the main thread (reads UIScreen).
+ (NSDictionary *)deviceInfo;

/// The clock of sample timestamps (systemUptime), in ms.
+ (double)nowMs;

/// The eye network the iris model runs (or last ran) with, as JSON: its
/// rngaze.version (name, shipped, sessions, net) plus "source" ("bundled",
/// or "documents" for a research copy in the app's Documents). "" when there
/// is none. Before the tracker has loaded one, finds the one it would load.
/// Any thread.
+ (NSString *)eyeNetworkInfo;

@end

NS_ASSUME_NONNULL_END
