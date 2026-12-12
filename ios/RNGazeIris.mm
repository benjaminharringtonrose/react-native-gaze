#import "RNGazeIris.h"

#include <algorithm>
#include <cmath>
#include <vector>

namespace rngaze {

// MediaPipe iris_landmark input, as benchmarks/analysis/iris_detect.py builds
// it: the crop padded (edge replicated) to 1.9x its side, the left eye
// mirrored, area-resized to 64 x 64, grey copied to 3 channels, 0..1.
constexpr int kIrisInput = 64;
constexpr int kIrisPadded = 274;                        // round(144 * 1.9)
constexpr int kIrisMargin = (kIrisPadded - kIrisCropSize) / 2;

// Area-resize weights along one axis: output i covers padded pixels
// [i * s, (i + 1) * s), s = 274 / 64, each weighted by its overlap.
struct AreaTaps {
  int first[kIrisInput];
  int count[kIrisInput];
  float weight[kIrisInput][7];
};

static const AreaTaps &areaTaps() {
  static const AreaTaps taps = [] {
    AreaTaps t {};
    const double s = (double)kIrisPadded / kIrisInput;
    for (int i = 0; i < kIrisInput; i++) {
      double a = i * s, b = (i + 1) * s;
      int p0 = (int)std::floor(a);
      int n = 0;
      for (int p = p0; p < b && n < 7; p++, n++) {
        double w = std::min(b, (double)p + 1) - std::max(a, (double)p);
        t.weight[i][n] = (float)(w / s);
      }
      t.first[i] = p0;
      t.count[i] = n;
    }
    return t;
  }();
  return taps;
}

// Padded coordinate -> crop pixel (edge replicated).
static inline int cropIndex(int padded) {
  int c = padded - kIrisMargin;
  return c < 0 ? 0 : (c >= kIrisCropSize ? kIrisCropSize - 1 : c);
}

// Fills `out` (64 x 64, 0..1) from a 144 x 144 crop.
void irisInput(const uint8_t *crop, bool mirror, float *out) {
  const AreaTaps &t = areaTaps();
  float rows[kIrisCropSize][kIrisInput];  // horizontal pass, per crop row
  for (int y = 0; y < kIrisCropSize; y++) {
    const uint8_t *r = crop + y * kIrisCropSize;
    for (int j = 0; j < kIrisInput; j++) {
      float v = 0;
      for (int k = 0; k < t.count[j]; k++) {
        int p = t.first[j] + k;
        if (mirror) {
          p = kIrisPadded - 1 - p;
        }
        v += t.weight[j][k] * r[cropIndex(p)];
      }
      rows[y][j] = v;
    }
  }
  for (int i = 0; i < kIrisInput; i++) {
    for (int j = 0; j < kIrisInput; j++) {
      float v = 0;
      for (int k = 0; k < t.count[i]; k++) {
        v += t.weight[i][k] * rows[cropIndex(t.first[i] + k)][j];
      }
      out[i * kIrisInput + j] = v / 255.0f;
    }
  }
}

} // namespace rngaze

using namespace rngaze;

@implementation RNGazeIrisNet {
  MLModel *_net;
  NSString *_inputName;
  NSArray<NSNumber *> *_inputShape;
  std::vector<float> _pixels;
}

+ (nullable instancetype)netWithCompiledModelAtURL:(NSURL *)url
{
  NSError *error = nil;
  MLModelConfiguration *config = [MLModelConfiguration new];
  // Not MLComputeUnitsAll: Core ML then runs this small network on the GPU,
  // where one prediction took 56 ms on an M-series Mac against 7.6 ms on the
  // CPU. Two eyes per frame held the tracker to about 10 fps on the phone, and
  // the dot moved in visible steps. Neural Engine, else CPU: never the GPU.
  config.computeUnits = MLComputeUnitsCPUAndNeuralEngine;
  MLModel *net = [MLModel modelWithContentsOfURL:url
                                   configuration:config
                                           error:&error];
  if (net == nil) {
    NSLog(@"[RNGaze] could not load the iris model: %@", error);
    return nil;
  }
  NSString *inputName = nil;
  NSArray<NSNumber *> *shape = nil;
  for (NSString *name in net.modelDescription.inputDescriptionsByName) {
    MLFeatureDescription *d = net.modelDescription.inputDescriptionsByName[name];
    if (d.type == MLFeatureTypeMultiArray) {
      inputName = name;
      shape = d.multiArrayConstraint.shape;
    }
  }
  NSInteger count = 1;
  for (NSNumber *n in shape) {
    count *= n.integerValue;
  }
  if (inputName == nil || count != kIrisInput * kIrisInput * 3) {
    NSLog(@"[RNGaze] unexpected iris model input %@ %@", inputName, shape);
    return nil;
  }
  RNGazeIrisNet *n = [RNGazeIrisNet new];
  n->_inputName = inputName;
  n->_inputShape = shape;
  n->_pixels.assign((size_t)kIrisInput * kIrisInput, 0);
  n->_net = net;
  NSLog(@"[RNGaze] iris model loaded (input %@ %@)", inputName, shape);
  return n;
}

- (BOOL)centre:(const uint8_t *)crop mirror:(BOOL)mirror out:(simd_float2 *)out
{
  rngaze::irisInput(crop, mirror, _pixels.data());
  NSError *error = nil;
  MLMultiArray *input =
      [[MLMultiArray alloc] initWithShape:_inputShape
                                 dataType:MLMultiArrayDataTypeFloat32
                                    error:&error];
  if (input == nil) {
    return NO;
  }
  float *dst = (float *)input.dataPointer;
  // NHWC (TFLite's layout) unless the channel axis comes first.
  BOOL channelsFirst = _inputShape.count == 4 &&
      _inputShape[1].integerValue == 3;
  const size_t plane = (size_t)kIrisInput * kIrisInput;
  for (size_t i = 0; i < plane; i++) {
    float v = _pixels[i];
    if (channelsFirst) {
      dst[i] = v;
      dst[plane + i] = v;
      dst[2 * plane + i] = v;
    } else {
      dst[3 * i] = v;
      dst[3 * i + 1] = v;
      dst[3 * i + 2] = v;
    }
  }
  MLDictionaryFeatureProvider *features = [[MLDictionaryFeatureProvider alloc]
      initWithDictionary:@{_inputName : input}
                   error:&error];
  id<MLFeatureProvider> result = [_net predictionFromFeatures:features
                                                            error:&error];
  if (result == nil) {
    return NO;
  }
  // output_iris: 5 points x (x, y, z) in input pixels; the first is the centre.
  MLMultiArray *iris = nil;
  for (NSString *name in result.featureNames) {
    MLMultiArray *a = [result featureValueForName:name].multiArrayValue;
    if (a != nil && a.count == 15) {
      iris = a;
    }
  }
  if (iris == nil) {
    return NO;
  }
  const float scale = (float)kIrisPadded / kIrisInput;
  float px = [iris[0] floatValue] * scale;
  float py = [iris[1] floatValue] * scale;
  if (mirror) {
    px = kIrisPadded - px;
  }
  const float mm = kIrisCropMm;
  *out = simd_make_float2((px - kIrisMargin - kIrisCropSize / 2.0f) * mm,
                          (py - kIrisMargin - kIrisCropSize / 2.0f) * mm);
  return YES;
}

@end

// The terms, in the order the tracker builds them (irisTerms in
// RNGazeTracker.mm) and the export script writes them.
static NSArray<NSString *> *netTermNames(void)
{
  return @[
    @"1", @"headYaw", @"headPitch", @"irisX", @"irisY", @"eyeYaw", @"eyePitch",
    @"lookUp", @"lookDown", @"lookIn", @"lookOut", @"squint", @"wide",
    @"irisX^2", @"irisY^2", @"irisX*irisY", @"browInnerUp", @"netYaw",
    @"netPitch", @"netYaw^2", @"netPitch^2", @"netYaw*netPitch"
  ];
}

// Copies `count` finite numbers from a JSON array. NO if it is anything else.
static BOOL readNumbers(id value, double *out, NSUInteger count)
{
  if (![value isKindOfClass:NSArray.class] || [value count] != count) {
    return NO;
  }
  for (NSUInteger i = 0; i < count; i++) {
    id v = value[i];
    if (![v isKindOfClass:NSNumber.class] || !std::isfinite([v doubleValue])) {
      return NO;
    }
    out[i] = [v doubleValue];
  }
  return YES;
}

// Parses rngaze.model (see eye_net_export.py): nil, or what is wrong with it.
static NSString *_Nullable parseNetModel(NSString *_Nullable json, NetModel *model)
{
  if (json == nil) {
    return @"no rngaze.model";
  }
  NSDictionary *d = [NSJSONSerialization
      JSONObjectWithData:[json dataUsingEncoding:NSUTF8StringEncoding]
                 options:0
                   error:nil];
  if (![d isKindOfClass:NSDictionary.class] || ![d[@"version"] isEqual:@1]) {
    return @"rngaze.model is not version 1";
  }
  if (![d[@"terms"] isEqual:netTermNames()]) {
    return @"rngaze.model has other terms";
  }
  NSArray *sides = @[ @"left", @"right" ];
  for (int e = 0; e < 2; e++) {
    NSDictionary *m = d[sides[e]];
    if (![m isKindOfClass:NSDictionary.class]) {
      return [NSString stringWithFormat:@"rngaze.model has no %@ eye", sides[e]];
    }
    NetModelEye &eye = model->eye[e];
    NSArray *weights = m[@"weights"];
    if (![weights isKindOfClass:NSArray.class] || weights.count != kNetModelTerms) {
      return @"rngaze.model weights have the wrong size";
    }
    for (int i = 0; i < kNetModelTerms; i++) {
      if (!readNumbers(weights[i], eye.weights[i], 2)) {
        return @"rngaze.model weights are not numbers";
      }
    }
    if (!readNumbers(m[@"mean"], eye.mean, kNetModelTerms) ||
        !readNumbers(m[@"scale"], eye.scale, kNetModelTerms) ||
        !readNumbers(m[@"netRange"], eye.netRange, 4) ||
        !readNumbers(m[@"irisRange"], eye.irisRange, 4)) {
      return @"rngaze.model mean, scale or ranges are malformed";
    }
    for (int i = 0; i < kNetModelTerms; i++) {
      if (eye.scale[i] <= 0) {
        return @"rngaze.model has a scale that is not positive";
      }
    }
  }
  return nil;
}

@implementation RNGazeEyeNet {
  MLModel *_net;
  MLMultiArray *_input;
  NetModel _model;
  NSString *_version;
}

- (NSString *)version
{
  return _version;
}

- (const NetModel &)model
{
  return _model;
}

+ (nullable instancetype)netWithCompiledModelAtURL:(NSURL *)url
{
  NSError *error = nil;
  MLModelConfiguration *config = [MLModelConfiguration new];
  // As for the iris network: Neural Engine, else CPU; never the GPU.
  config.computeUnits = MLComputeUnitsCPUAndNeuralEngine;
  MLModel *net = [MLModel modelWithContentsOfURL:url
                                   configuration:config
                                           error:&error];
  if (net == nil) {
    NSLog(@"[RNGaze] could not load the eye network: %@", error);
    return nil;
  }
  // The iris model's tables expect head-frame angles in degrees. An eye
  // network without this tag (an older research copy, with cm on the screen)
  // would throw the estimate off the screen.
  NSString *kind =
      net.modelDescription.metadata[MLModelCreatorDefinedKey][@"rngaze.output"];
  if (![kind isEqualToString:@"head_angles_deg"]) {
    NSLog(@"[RNGaze] ignoring the eye network at %@: its output is %@, not "
          @"head_angles_deg",
          url.path, kind ?: @"untagged");
    return nil;
  }
  NetModel model;
  NSString *problem = parseNetModel(
      net.modelDescription.metadata[MLModelCreatorDefinedKey][@"rngaze.model"], &model);
  if (problem != nil) {
    NSLog(@"[RNGaze] ignoring the eye network at %@: %@", url.path, problem);
    return nil;
  }
  MLFeatureDescription *in = net.modelDescription.inputDescriptionsByName[@"eyes"];
  MLFeatureDescription *out = net.modelDescription.outputDescriptionsByName[@"gaze"];
  NSArray<NSNumber *> *shape = in.multiArrayConstraint.shape;
  if (in == nil || out == nil || shape.count != 4 || shape[1].integerValue != 2 ||
      shape[2].integerValue != kIrisCropSize || shape[3].integerValue != kIrisCropSize) {
    NSLog(@"[RNGaze] unexpected eye network inputs %@", shape);
    return nil;
  }
  MLMultiArray *input = [[MLMultiArray alloc] initWithShape:shape
                                                   dataType:MLMultiArrayDataTypeFloat32
                                                      error:&error];
  if (input == nil) {
    return nil;
  }
  RNGazeEyeNet *n = [RNGazeEyeNet new];
  n->_net = net;
  n->_input = input;
  n->_model = model;
  id version = net.modelDescription.metadata[MLModelCreatorDefinedKey][@"rngaze.version"];
  n->_version = [version isKindOfClass:[NSString class]] ? version : nil;
  NSLog(@"[RNGaze] eye network loaded: %@", n->_version ?: @"unnamed");
  return n;
}

- (BOOL)gaze:(const uint8_t *)crops out:(simd_float2 *)out
{
  float *dst = (float *)_input.dataPointer;
  const size_t count = (size_t)2 * kIrisCropSize * kIrisCropSize;
  for (size_t i = 0; i < count; i++) {
    dst[i] = crops[i];
  }
  NSError *error = nil;
  MLDictionaryFeatureProvider *features = [[MLDictionaryFeatureProvider alloc]
      initWithDictionary:@{@"eyes" : _input}
                   error:&error];
  id<MLFeatureProvider> result = [_net predictionFromFeatures:features
                                                         error:&error];
  MLMultiArray *g = [result featureValueForName:@"gaze"].multiArrayValue;
  if (g == nil || g.count != 4) {
    return NO;
  }
  out[0] = simd_make_float2([g[0] floatValue], [g[1] floatValue]);
  out[1] = simd_make_float2([g[2] floatValue], [g[3] floatValue]);
  return std::isfinite(out[0].x) && std::isfinite(out[0].y) &&
      std::isfinite(out[1].x) && std::isfinite(out[1].y);
}

@end
