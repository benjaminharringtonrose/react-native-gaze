// Experimental iris model (RFC 0002): MediaPipe's iris_landmark network,
// converted to Core ML, run on one eye crop. Shared by RNGazeTracker.mm and
// the Mac test tool in benchmarks/native, so both run the same code.
// Foundation, Core ML and simd only (no UIKit / ARKit).
#import <CoreML/CoreML.h>
#import <Foundation/Foundation.h>
#include <cstdint>
#include <simd/simd.h>

namespace rngaze {
/// The eye crops it expects: 144 x 144 grey, 36 mm on the face (the tracker's
/// kEyeCropSize / kEyeCropMeters; see "Eye-crop files" in benchmarks/README.md).
constexpr int kIrisCropSize = 144;
constexpr float kIrisCropMm = 36.0f / kIrisCropSize;

/// Fills `out` (64 x 64, 0..1) as benchmarks/analysis/iris_detect.py does:
/// the crop padded (edge replicated) to 1.9x its side, mirrored if asked,
/// area-resized to 64 x 64.
void irisInput(const uint8_t *_Nonnull crop, bool mirror, float *_Nonnull out);

/// The iris model's terms with the eye network: the 17 of the iris model,
/// then the network's yaw, pitch, their squares and product (each / 12).
constexpr int kNetModelTerms = 22;

/// One eye's linear model for the eye network's outputs, fitted together
/// with that network (benchmarks/analysis/eye_net_export.py) and stored in
/// its Core ML metadata (rngaze.model), so the two can't get out of step.
struct NetModelEye {
  double weights[kNetModelTerms][2];  // raw weights: angles = x . weights
  double mean[kNetModelTerms];        // the terms' training mean and scale,
  double scale[kNetModelTerms];       // for the 5-dot calibration
  double netRange[4];   // network outputs seen in fitting (deg), clamped to
  double irisRange[4];  // iris centres seen in fitting (mm), clamped to
};
struct NetModel {
  NetModelEye eye[2];  // left, right
};
} // namespace rngaze

NS_ASSUME_NONNULL_BEGIN

@interface RNGazeIrisNet : NSObject
/// Loads a compiled model (.mlmodelc). nil (and a log line) when it cannot.
+ (nullable instancetype)netWithCompiledModelAtURL:(NSURL *)url;
/// The iris centre in one crop, mm from the crop centre (x right, y down).
/// `mirror`: YES for the user's left eye. NO when the network fails.
- (BOOL)centre:(const uint8_t *)crop mirror:(BOOL)mirror out:(simd_float2 *)out;
@end

/// Experimental eye-image gaze network (benchmarks/data/eye-net: trained on
/// eyetrackingdata, fine-tuned on the recorded sessions; bundled as
/// ios/models/eye_gaze.mlmodelc). Input: both eye crops, 144 x 144 grey each,
/// left then right, not mirrored. Output: each eye's gaze in the head's frame
/// (yaw, pitch in degrees, ARKit's face axes), used as more terms of the iris
/// model. A model without the metadata tag rngaze.output = head_angles_deg,
/// or without a valid linear model in rngaze.model, is refused (nil).
@interface RNGazeEyeNet : NSObject
+ (nullable instancetype)netWithCompiledModelAtURL:(NSURL *)url;
/// `crops`: the two crops back to back. out[0] left eye, out[1] right.
- (BOOL)gaze:(const uint8_t *)crops out:(simd_float2 *)out;
/// The linear model fitted with this network (from rngaze.model).
@property(nonatomic, readonly) const rngaze::NetModel &model;
/// Which network this is: rngaze.version, a JSON object written by
/// scripts/model-ship.sh (name, shipped, sessions, net), or nil when the
/// model has none (shipped before names existed).
@property(nonatomic, readonly, nullable) NSString *version;
@end

NS_ASSUME_NONNULL_END
