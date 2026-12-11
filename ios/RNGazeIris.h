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
/// model. A model without the metadata tag rngaze.output = head_angles_deg is
/// refused (nil).
@interface RNGazeEyeNet : NSObject
+ (nullable instancetype)netWithCompiledModelAtURL:(NSURL *)url;
/// `crops`: the two crops back to back. out[0] left eye, out[1] right.
- (BOOL)gaze:(const uint8_t *)crops out:(simd_float2 *)out;
@end

NS_ASSUME_NONNULL_END
