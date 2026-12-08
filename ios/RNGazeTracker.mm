#import "RNGazeTracker.h"

#import <ARKit/ARKit.h>
#import <UIKit/UIKit.h>
#include <algorithm>
#include <atomic>
#include <cmath>
#include <mach/mach.h>
#include <simd/simd.h>
#include <string>
#include <sys/resource.h>
#include <sys/sysctl.h>

namespace {

// Approximate density of iPhone screens in points per inch. 2x Retina panels
// are 326 ppi (163 pt/in); 3x OLED panels are 458-460 ppi (~153 pt/in).
// Calibration absorbs the residual error, including models that differ.
constexpr double kPointsPerInch2x = 163.0;
constexpr double kPointsPerInch3x = 153.0;
constexpr double kMetersPerInch = 0.0254;

// Distance in points from the top edge of the screen down to the TrueDepth
// camera, which sits in the notch / Dynamic Island on supported iPhones.
constexpr double kCameraOffsetFromTopPoints = 18.0;

// +1 when view-space +x is the user's right as they look at the screen. Flip
// if a device test shows the uncalibrated estimate mirrored horizontally.
constexpr double kMirrorX = 1.0;

inline double clampd(double v, double lo, double hi) {
  if (!std::isfinite(v)) {
    return (lo + hi) / 2.0;
  }
  return v < lo ? lo : (v > hi ? hi : v);
}

inline simd_float3 xyz(simd_float4 v) {
  return simd_make_float3(v.x, v.y, v.z);
}


// ---- Calibration-free gaze model (RFC 0001, M2) ----------------------------
// ARKit reports each eye's rotation in the head at about a half to a third of
// the true angle, and with an offset that follows head pitch. The model maps
// head angles, ARKit's eye-in-head angles and the eye blendshapes linearly to
// the gaze angle of each eye, then casts each eye's ray onto the screen.
// Fitted by benchmarks/analysis/fit_gaze.py --export on 8 sessions, then
// refitted by `benchmarks/analysis/fit_lids.py --refit 0.003` on an
// eye-openness session (each dot held relaxed, wide, narrow), pulled toward
// that fit. In the 8 sessions the eyes were wider when looking up, so the
// first fit read eyelid shape as gaze; the refit places all three eyelid
// states on the dot.
// Rows: 1, headYaw, headPitch, eyeYaw, eyePitch, lookUp, lookDown, lookIn,
// lookOut, squint, wide, blink. Columns: yaw, pitch (radians).
constexpr double kLeftEyeModel[12][2] = {
    {-0.021550, -0.070756},  // 1
    { 1.428910, -0.001124},  // headYaw
    {-0.002705,  0.880033},  // headPitch
    { 1.475388, -0.418764},  // eyeYaw
    { 0.141411,  0.580692},  // eyePitch
    { 0.088251,  0.145844},  // lookUp
    { 0.046888, -1.173843},  // lookDown
    { 0.259875,  0.174215},  // lookIn
    { 0.064132,  0.187245},  // lookOut
    { 0.076208,  0.163104},  // squint
    {-0.064194,  0.191176},  // wide
    {-0.034249,  0.294770},  // blink
};
constexpr double kRightEyeModel[12][2] = {
    { 0.049682, -0.047499},  // 1
    { 1.435450,  0.022443},  // headYaw
    { 0.053995,  0.857169},  // headPitch
    { 1.515046, -0.081148},  // eyeYaw
    { 0.210009,  0.845022},  // eyePitch
    {-0.081169,  0.016191},  // lookUp
    { 0.128032, -1.011528},  // lookDown
    {-0.060353, -0.025110},  // lookIn
    { 0.161606,  0.046609},  // lookOut
    { 0.229118,  0.135340},  // squint
    {-0.054267,  0.187048},  // wide
    {-0.060972,  0.296344},  // blink
};

struct Angles {
  double yaw;
  double pitch;
};

// Yaw/pitch of a view-space direction, taken toward the screen (+z).
inline Angles anglesOf(simd_float3 d) {
  if (d.z < 0) {
    d = -d;
  }
  double horizontal = std::hypot((double)d.x, (double)d.z);
  return {std::atan2((double)d.x, (double)d.z),
          std::atan2((double)d.y, horizontal)};
}

// Where one eye looks on the z = 0 plane, in view-space meters.
// Blink input cap: narrowed eyes read about 0.5; a full blink (1.0) should
// not move the estimate further.
constexpr double kMaxModelBlink = 0.6;

inline simd_double2 modelEyeHit(const double (&model)[12][2],
                                simd_float3 eyePos,
                                simd_float3 eyeDir,
                                Angles head,
                                const double (&blend)[7]) {
  Angles eye = anglesOf(eyeDir);
  const double x[12] = {
      1.0,
      head.yaw,
      head.pitch,
      eye.yaw - head.yaw,
      eye.pitch - head.pitch,
      blend[0],
      blend[1],
      blend[2],
      blend[3],
      blend[4],
      blend[5],
      std::min(blend[6], kMaxModelBlink),
  };
  double yaw = 0;
  double pitch = 0;
  for (int i = 0; i < 12; i++) {
    yaw += x[i] * model[i][0];
    pitch += x[i] * model[i][1];
  }
  double cy = std::cos(yaw);
  simd_double3 dir = {std::tan(yaw), std::tan(pitch) / (cy > 1e-3 ? cy : 1e-3),
                      1.0};
  double t = -(double)eyePos.z;  // dir.z == 1
  return {eyePos.x + t * dir.x, eyePos.y + t * dir.y};
}

double processCpuTimeMs() {
  struct rusage usage {};
  if (getrusage(RUSAGE_SELF, &usage) != 0) {
    return -1;
  }
  return (usage.ru_utime.tv_sec + usage.ru_stime.tv_sec) * 1000.0 +
      (usage.ru_utime.tv_usec + usage.ru_stime.tv_usec) / 1000.0;
}

double processMemoryBytes() {
  task_vm_info_data_t info {};
  mach_msg_type_number_t count = TASK_VM_INFO_COUNT;
  if (task_info(mach_task_self(), TASK_VM_INFO, (task_info_t)&info, &count) !=
      KERN_SUCCESS) {
    return -1;
  }
  return (double)info.phys_footprint;
}

NSString *hardwareModel() {
  size_t size = 0;
  if (sysctlbyname("hw.machine", nullptr, &size, nullptr, 0) != 0 || size == 0) {
    return @"unknown";
  }
  std::string buffer(size, '\0');
  if (sysctlbyname("hw.machine", buffer.data(), &size, nullptr, 0) != 0) {
    return @"unknown";
  }
  return [NSString stringWithUTF8String:buffer.c_str()] ?: @"unknown";
}

// The slowest format that still meets maxFrameRate, keeping the default
// format's resolution when it can (resolution changes tracking quality, which
// the benchmark should measure separately). nil keeps ARKit's default.
ARVideoFormat *chooseVideoFormat(double maxFrameRate) {
  NSArray<ARVideoFormat *> *formats =
      ARFaceTrackingConfiguration.supportedVideoFormats;
  ARVideoFormat *preferred = formats.firstObject;
  if (preferred == nil || maxFrameRate <= 0) {
    return nil;
  }
  ARVideoFormat *best = nil;
  for (ARVideoFormat *format in formats) {
    if (format.framesPerSecond + 0.5 < maxFrameRate) {
      continue;
    }
    if (best == nil || format.framesPerSecond < best.framesPerSecond) {
      best = format;
    } else if (
        format.framesPerSecond == best.framesPerSecond &&
        CGSizeEqualToSize(format.imageResolution, preferred.imageResolution) &&
        !CGSizeEqualToSize(best.imageResolution, preferred.imageResolution)) {
      best = format;
    }
  }
  return best;
}

NSString *describeFormat(ARVideoFormat *format) {
  if (format == nil) {
    return @"";
  }
  return [NSString stringWithFormat:@"%.0fx%.0f@%ld",
                                    format.imageResolution.width,
                                    format.imageResolution.height,
                                    (long)format.framesPerSecond];
}

NSString *describeFormats(NSArray<ARVideoFormat *> *formats) {
  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  for (ARVideoFormat *format in formats) {
    [parts addObject:describeFormat(format)];
  }
  return [parts componentsJoinedByString:@","];
}

double pointsPerInchForScreen(UIScreen *screen) {
  return screen.nativeScale >= 2.5 ? kPointsPerInch3x : kPointsPerInch2x;
}

} // namespace

@interface RNGazeTracker () <ARSessionDelegate>
// Set on the main thread at start, read from the JS thread.
@property (atomic, copy) NSString *videoFormatDescription;
@end

@implementation RNGazeTracker {
  ARSession *_session;
  dispatch_queue_t _queue;
  NSTimeInterval _lastEmitTimestamp;
  BOOL _isRunning;

  // Cached on the main thread at start; read on _queue.
  double _screenWidthPoints;
  double _screenHeightPoints;
  double _pointsPerMeter;

  // Benchmark counters. Written on _queue, read from the JS thread.
  std::atomic<uint64_t> _cameraFrames;
  std::atomic<uint64_t> _processedFrames;
  std::atomic<uint64_t> _emittedSamples;
  std::atomic<uint64_t> _faceSamples;
  // Written only on _queue; atomic so the JS thread can read them.
  std::atomic<double> _deliveryMsSum;
  std::atomic<double> _processingMsSum;
}

+ (BOOL)isSupported
{
  return [ARFaceTrackingConfiguration isSupported];
}

- (instancetype)init
{
  if (self = [super init]) {
    _queue = dispatch_queue_create("com.rngaze.tracker", DISPATCH_QUEUE_SERIAL);
    _maxFrameRate = 30.0;
  }
  return self;
}

- (BOOL)isRunning
{
  return _isRunning;
}

- (void)start
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (self->_isRunning) {
      return;
    }
    if (![ARFaceTrackingConfiguration isSupported]) {
      [self.delegate gazeTracker:self
                 didFailWithCode:@"unsupported"
                         message:@"Face tracking requires a TrueDepth camera."];
      return;
    }

    UIScreen *screen = [UIScreen mainScreen];
    CGSize size = screen.bounds.size;
    // Always portrait dimensions; the projection below is portrait-only.
    self->_screenWidthPoints = MIN(size.width, size.height);
    self->_screenHeightPoints = MAX(size.width, size.height);
    double pointsPerInch = pointsPerInchForScreen(screen);
    self->_pointsPerMeter = pointsPerInch / kMetersPerInch;
    self->_lastEmitTimestamp = 0;

    ARFaceTrackingConfiguration *configuration =
        [ARFaceTrackingConfiguration new];
    configuration.lightEstimationEnabled = NO;
    configuration.maximumNumberOfTrackedFaces = 1;
    // ARKit tracks every camera frame, so a 60 fps format at a 30 fps cap
    // does twice the work for frames we then drop.
    // Responsive mode keeps ARKit's default format: at a 30 fps cap that is
    // ~1 frame less latency for ~1.6x the CPU (see benchmarks/README.md).
    ARVideoFormat *format =
        self.responsive ? nil : chooseVideoFormat(self.maxFrameRate);
    if (format != nil) {
      configuration.videoFormat = format;
    }
    self.videoFormatDescription = describeFormat(configuration.videoFormat);

    ARSession *session = [ARSession new];
    session.delegate = self;
    session.delegateQueue = self->_queue;
    self->_session = session;
    self->_isRunning = YES;
    [session runWithConfiguration:configuration
                          options:ARSessionRunOptionResetTracking |
                                  ARSessionRunOptionRemoveExistingAnchors];
  });
}

- (void)stop
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (!self->_isRunning) {
      return;
    }
    self->_isRunning = NO;
    self.videoFormatDescription = @"";
    [self->_session pause];
    self->_session.delegate = nil;
    self->_session = nil;
  });
}

#pragma mark - ARSessionDelegate

- (NSDictionary *)stats
{
  return @{
    @"uptimeMs" : @([NSProcessInfo processInfo].systemUptime * 1000.0),
    @"cameraFrames" : @(_cameraFrames.load()),
    @"processedFrames" : @(_processedFrames.load()),
    @"emittedSamples" : @(_emittedSamples.load()),
    @"faceSamples" : @(_faceSamples.load()),
    @"cpuTimeMs" : @(processCpuTimeMs()),
    @"memoryBytes" : @(processMemoryBytes()),
    @"backend" : @"arkit",
    @"videoFormat" : self.videoFormatDescription ?: @"",
    @"deliveryMsSum" : @(_deliveryMsSum.load()),
    @"processingMsSum" : @(_processingMsSum.load()),
  };
}

+ (NSDictionary *)deviceInfo
{
  UIScreen *screen = [UIScreen mainScreen];
  CGSize size = screen.bounds.size;
  return @{
    @"model" : hardwareModel(),
    @"screenWidth" : @(MIN(size.width, size.height)),
    @"screenHeight" : @(MAX(size.width, size.height)),
    @"pointsPerInch" : @(pointsPerInchForScreen(screen)),
    // iOS has no API for physical density; this is a per-scale estimate.
    @"pointsPerInchSource" : @"estimate",
    @"videoFormats" : describeFormats(ARFaceTrackingConfiguration.supportedVideoFormats),
  };
}

+ (double)nowMs
{
  return [NSProcessInfo processInfo].systemUptime * 1000.0;
}

// Records stage timings and counts for one emitted sample and returns its
// latency (capture -> now) in ms. ARKit timestamps use the systemUptime clock.
- (double)finishFrame:(ARFrame *)frame
                entry:(NSTimeInterval)entry
                 face:(BOOL)face
{
  NSTimeInterval now = [NSProcessInfo processInfo].systemUptime;
  _deliveryMsSum.store(_deliveryMsSum.load() + (entry - frame.timestamp) * 1000.0);
  _processingMsSum.store(_processingMsSum.load() + (now - entry) * 1000.0);
  _emittedSamples.fetch_add(1, std::memory_order_relaxed);
  if (face) {
    _faceSamples.fetch_add(1, std::memory_order_relaxed);
  }
  return (now - frame.timestamp) * 1000.0;
}

- (void)session:(ARSession *)session didUpdateFrame:(ARFrame *)frame
{
  NSTimeInterval entry = [NSProcessInfo processInfo].systemUptime;
  _cameraFrames.fetch_add(1, std::memory_order_relaxed);
  double maxFrameRate = self.maxFrameRate > 0 ? self.maxFrameRate : 30.0;
  // Small tolerance so a 30 fps cap on a 60 fps stream does not drop to 20.
  if (frame.timestamp - _lastEmitTimestamp < (1.0 / maxFrameRate) - 0.002) {
    return;
  }
  _lastEmitTimestamp = frame.timestamp;
  _processedFrames.fetch_add(1, std::memory_order_relaxed);

  ARFaceAnchor *face = nil;
  for (ARAnchor *anchor in frame.anchors) {
    if ([anchor isKindOfClass:[ARFaceAnchor class]]) {
      face = (ARFaceAnchor *)anchor;
      break;
    }
  }

  double timestampMs = frame.timestamp * 1000.0;
  id<RNGazeTrackerDelegate> delegate = self.delegate;

  if (face == nil || !face.isTracked) {
    [delegate gazeTracker:self
          didOutputSample:@{
            @"timestamp" : @(timestampMs),
            @"faceDetected" : @NO,
            @"estimateX" : @0.5,
            @"estimateY" : @0.5,
            @"features" : @[],
            @"headYaw" : @0,
            @"headPitch" : @0,
            @"headRoll" : @0,
            @"leftEyeBlink" : @0,
            @"rightEyeBlink" : @0,
            @"faceDistance" : @(-1),
            @"latencyMs" : @([self finishFrame:frame entry:entry face:NO]),
          }];
    return;
  }

  // Face space -> portrait view space (x right, y up, z toward the user; the
  // camera is at the origin and the screen lies in the z = 0 plane).
  simd_float4x4 view =
      [frame.camera viewMatrixForOrientation:UIInterfaceOrientationPortrait];
  simd_float4x4 faceToView = simd_mul(view, face.transform);

  simd_float3 leftEye =
      xyz(simd_mul(faceToView, face.leftEyeTransform.columns[3]));
  simd_float3 rightEye =
      xyz(simd_mul(faceToView, face.rightEyeTransform.columns[3]));
  simd_float3 eyeMid = (leftEye + rightEye) * 0.5f;
  simd_float3 lookAt = face.lookAtPoint;
  simd_float3 target =
      xyz(simd_mul(faceToView, simd_make_float4(lookAt, 1.0f)));
  simd_float3 leftDir =
      simd_normalize(xyz(simd_mul(faceToView, face.leftEyeTransform.columns[2])));
  simd_float3 rightDir =
      simd_normalize(xyz(simd_mul(faceToView, face.rightEyeTransform.columns[2])));

  // Head orientation from the face axes expressed in view space.
  simd_float3 faceX = simd_normalize(xyz(faceToView.columns[0]));
  simd_float3 faceZ = simd_normalize(xyz(faceToView.columns[2]));

  NSDictionary<ARBlendShapeLocation, NSNumber *> *blend = face.blendShapes;
  auto bs = ^double(ARBlendShapeLocation key) {
    return [blend[key] doubleValue];
  };
  const double leftBlend[7] = {
      bs(ARBlendShapeLocationEyeLookUpLeft), bs(ARBlendShapeLocationEyeLookDownLeft),
      bs(ARBlendShapeLocationEyeLookInLeft), bs(ARBlendShapeLocationEyeLookOutLeft),
      bs(ARBlendShapeLocationEyeSquintLeft), bs(ARBlendShapeLocationEyeWideLeft),
      bs(ARBlendShapeLocationEyeBlinkLeft),
  };
  const double rightBlend[7] = {
      bs(ARBlendShapeLocationEyeLookUpRight), bs(ARBlendShapeLocationEyeLookDownRight),
      bs(ARBlendShapeLocationEyeLookInRight), bs(ARBlendShapeLocationEyeLookOutRight),
      bs(ARBlendShapeLocationEyeSquintRight), bs(ARBlendShapeLocationEyeWideRight),
      bs(ARBlendShapeLocationEyeBlinkRight),
  };

  // The gaze model: the mean of the two eyes' screen hits.
  Angles head = anglesOf(faceZ);
  simd_double2 hit =
      (modelEyeHit(kLeftEyeModel, leftEye, leftDir, head, leftBlend) +
       modelEyeHit(kRightEyeModel, rightEye, rightDir, head, rightBlend)) *
      0.5;
  double hitX = hit.x;
  double hitY = hit.y;

  double xPoints = _screenWidthPoints / 2.0 + kMirrorX * hitX * _pointsPerMeter;
  double yPoints = kCameraOffsetFromTopPoints - hitY * _pointsPerMeter;
  double estimateX = clampd(xPoints / _screenWidthPoints, -1.0, 2.0);
  double estimateY = clampd(yPoints / _screenHeightPoints, -1.0, 2.0);

  double yaw = std::atan2(kMirrorX * faceZ.x, faceZ.z);
  double pitch = std::asin(clampd(faceZ.y, -1.0, 1.0));
  double roll = std::atan2(faceX.y, faceX.x);

  double leftBlink = [blend[ARBlendShapeLocationEyeBlinkLeft] doubleValue];
  double rightBlink = [blend[ARBlendShapeLocationEyeBlinkRight] doubleValue];

  double distance = simd_length(eyeMid);

  NSMutableDictionary *sample = [@{
          @"timestamp" : @(timestampMs),
          @"faceDetected" : @YES,
          @"estimateX" : @(estimateX),
          @"estimateY" : @(estimateY),
          // Keep the order stable: calibration models are fitted against it.
          @"features" : @[
            @(estimateX),
            @(estimateY),
            @(clampd(lookAt.x, -10, 10)),
            @(clampd(lookAt.y, -10, 10)),
            @(yaw),
            @(pitch),
          ],
          @"headYaw" : @(yaw),
          @"headPitch" : @(pitch),
          @"headRoll" : @(roll),
          @"leftEyeBlink" : @(leftBlink),
          @"rightEyeBlink" : @(rightBlink),
          @"faceDistance" : @(std::isfinite(distance) ? distance : -1.0),
  } mutableCopy];

  if (self.includeRaw) {
    // Order must match RAW_FEATURE_NAMES in src/benchmark.ts. View space:
    // meters, x right, y up, z toward the user, camera at the origin.
    simd_float3 faceY = simd_normalize(xyz(faceToView.columns[1]));
    auto b = ^double(ARBlendShapeLocation key) {
      return [blend[key] doubleValue];
    };
    NSMutableArray<NSNumber *> *raw = [NSMutableArray arrayWithCapacity:48];
    auto push3 = ^(simd_float3 v) {
      [raw addObject:@(v.x)];
      [raw addObject:@(v.y)];
      [raw addObject:@(v.z)];
    };
    push3(leftEye);
    push3(rightEye);
    push3(leftDir);
    push3(rightDir);
    push3(target);
    push3(lookAt);
    push3(faceX);
    push3(faceY);
    push3(faceZ);
    for (ARBlendShapeLocation key in @[
           ARBlendShapeLocationEyeLookUpLeft, ARBlendShapeLocationEyeLookUpRight,
           ARBlendShapeLocationEyeLookDownLeft, ARBlendShapeLocationEyeLookDownRight,
           ARBlendShapeLocationEyeLookInLeft, ARBlendShapeLocationEyeLookInRight,
           ARBlendShapeLocationEyeLookOutLeft, ARBlendShapeLocationEyeLookOutRight,
           ARBlendShapeLocationEyeSquintLeft, ARBlendShapeLocationEyeSquintRight,
           ARBlendShapeLocationEyeWideLeft, ARBlendShapeLocationEyeWideRight,
           ARBlendShapeLocationBrowInnerUp,
         ]) {
      [raw addObject:@(b(key))];
    }
    [raw addObject:@(leftBlink)];
    [raw addObject:@(rightBlink)];
    sample[@"raw"] = raw;
  }

  sample[@"latencyMs"] = @([self finishFrame:frame entry:entry face:YES]);
  [delegate gazeTracker:self didOutputSample:sample];
}

- (void)session:(ARSession *)session didFailWithError:(NSError *)error
{
  _isRunning = NO;
  NSString *code = @"session_failed";
  if ([error.domain isEqualToString:ARErrorDomain] &&
      error.code == ARErrorCodeCameraUnauthorized) {
    code = @"permission_denied";
  }
  [self.delegate gazeTracker:self
             didFailWithCode:code
                     message:error.localizedDescription ?: @"ARKit session failed."];
}

- (void)sessionWasInterrupted:(ARSession *)session
{
  [self.delegate gazeTracker:self
             didFailWithCode:@"interrupted"
                     message:@"Tracking was interrupted (the app moved to the "
                             @"background or the camera became unavailable)."];
}

@end
