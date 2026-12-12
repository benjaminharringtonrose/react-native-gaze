#import "RNGaze.h"
#import "RNGazeExport.h"
#import "RNGazeTracker.h"

#import <AVFoundation/AVFoundation.h>

static NSString *RNGazePermissionString(AVAuthorizationStatus status)
{
  switch (status) {
    case AVAuthorizationStatusAuthorized:
      return @"granted";
    case AVAuthorizationStatusNotDetermined:
      return @"undetermined";
    case AVAuthorizationStatusDenied:
    case AVAuthorizationStatusRestricted:
    default:
      return @"denied";
  }
}

@interface RNGaze () <RNGazeTrackerDelegate>
@end

@implementation RNGaze {
  RNGazeTracker *_tracker;
}

+ (NSString *)moduleName
{
  return @"RNGaze";
}

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (instancetype)init
{
  if (self = [super init]) {
    _tracker = [RNGazeTracker new];
    _tracker.delegate = self;
  }
  return self;
}

- (void)invalidate
{
  [_tracker stop];
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativeGazeSpecJSI>(params);
}

#pragma mark - NativeGazeSpec

- (NSNumber *)isSupported
{
  return @([RNGazeTracker isSupported]);
}

- (NSString *)getCameraPermissionStatus
{
  return RNGazePermissionString(
      [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeVideo]);
}

- (void)requestCameraPermission:(RCTPromiseResolveBlock)resolve
                         reject:(RCTPromiseRejectBlock)reject
{
  AVAuthorizationStatus status =
      [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeVideo];
  if (status != AVAuthorizationStatusNotDetermined) {
    resolve(RNGazePermissionString(status));
    return;
  }
  [AVCaptureDevice requestAccessForMediaType:AVMediaTypeVideo
                           completionHandler:^(BOOL granted) {
                             resolve(granted ? @"granted" : @"denied");
                           }];
}

- (void)start:(JS::NativeGaze::NativeGazeStartOptions &)options
      resolve:(RCTPromiseResolveBlock)resolve
       reject:(RCTPromiseRejectBlock)reject
{
  if (![RNGazeTracker isSupported]) {
    reject(@"unsupported",
           @"Gaze tracking requires a device with a TrueDepth camera.", nil);
    return;
  }
  AVAuthorizationStatus status =
      [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeVideo];
  if (status != AVAuthorizationStatusAuthorized) {
    reject(@"permission_denied",
           @"Camera permission has not been granted. Call "
           @"requestCameraPermission() first.",
           nil);
    return;
  }
  _tracker.maxFrameRate = options.maxFrameRate().value_or(30.0);
  _tracker.responsive = [options.mode() isEqualToString:@"responsive"];
  _tracker.includeRaw = options.includeRaw().value_or(false);
  _tracker.eyeCropFile = options.eyeCropFile();
  _tracker.irisModel = options.irisModel().value_or(false);
  [_tracker start];
  resolve(nil);
}

- (void)stop:(RCTPromiseResolveBlock)resolve
      reject:(RCTPromiseRejectBlock)reject
{
  [_tracker stop];
  resolve(nil);
}

- (NSDictionary *)getStats
{
  return [_tracker stats];
}

- (NSNumber *)now
{
  return @([RNGazeTracker nowMs]);
}

- (NSString *)getEyeNetwork
{
  return [RNGazeTracker eyeNetworkInfo];
}

- (NSDictionary *)getDeviceInfo
{
  // UIScreen is main-thread only; sync methods run on the JS thread.
  if ([NSThread isMainThread]) {
    return [RNGazeTracker deviceInfo];
  }
  __block NSDictionary *info = nil;
  dispatch_sync(dispatch_get_main_queue(), ^{
    info = [RNGazeTracker deviceInfo];
  });
  return info;
}

- (void)irisCalibrationStart
{
  [_tracker startIrisCalibration];
}

- (void)irisCalibrationRecord:(double)x y:(double)y
{
  [_tracker recordIrisCalibrationAtX:x y:y];
}

- (void)irisCalibrationPause
{
  [_tracker pauseIrisCalibration];
}

- (NSDictionary *)irisCalibrationSolve
{
  return [_tracker solveIrisCalibration];
}

- (void)setIrisCalibration:(NSArray *)adjustment
{
  [_tracker setIrisCalibration:adjustment];
}

#pragma mark - Export (research)

- (void)exportPickFolder:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [RNGazeExport pickFolderWithCompletion:^(NSString *name, NSString *error) {
    if (error != nil) {
      reject(@"export", error, nil);
    } else {
      resolve(name ?: @"");
    }
  }];
}

- (NSString *)exportFolderName
{
  return [RNGazeExport folderName] ?: @"";
}

- (void)exportClearFolder
{
  [RNGazeExport clearFolder];
}

- (void)exportWriteText:(NSString *)name
                   text:(NSString *)text
                resolve:(RCTPromiseResolveBlock)resolve
                 reject:(RCTPromiseRejectBlock)reject
{
  [RNGazeExport writeText:text
                     name:name
               completion:^(NSString *error) {
                 if (error != nil) {
                   reject(@"export", error, nil);
                 } else {
                   resolve(nil);
                 }
               }];
}

- (void)exportMoveEyeCrops:(NSString *)name
                   resolve:(RCTPromiseResolveBlock)resolve
                    reject:(RCTPromiseRejectBlock)reject
{
  // After a stop the tracker closes the file on its queue: wait for that.
  [_tracker afterPendingWork:^(BOOL writingEyeCrops) {
    if (writingEyeCrops && [self->_tracker.eyeCropFile isEqualToString:name]) {
      reject(@"export", @"The eye crops are still being recorded.", nil);
      return;
    }
    [RNGazeExport moveEyeCrops:name
                    completion:^(NSString *error) {
                      if (error != nil) {
                        reject(@"export", error, nil);
                      } else {
                        resolve(nil);
                      }
                    }];
  }];
}

#pragma mark - RNGazeTrackerDelegate

- (void)gazeTracker:(RNGazeTracker *)tracker didOutputSample:(NSDictionary *)sample
{
  [self emitOnGazeSample:sample];
}

- (void)gazeTracker:(RNGazeTracker *)tracker
    didFailWithCode:(NSString *)code
            message:(NSString *)message
{
  [self emitOnGazeError:@{@"code" : code, @"message" : message}];
}

@end
