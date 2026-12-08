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

@property (nonatomic, readonly) BOOL isRunning;

- (void)start;
- (void)stop;

@end

NS_ASSUME_NONNULL_END
