#import "RNGazeExport.h"

#import <UIKit/UIKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

static NSString *const kBookmarkKey = @"rngaze.exportFolderBookmark";

@interface RNGazeFolderPicker : NSObject <UIDocumentPickerDelegate>
@property(nonatomic, copy) void (^completion)(NSURL *_Nullable url);
@end

@implementation RNGazeFolderPicker
- (void)documentPicker:(UIDocumentPickerViewController *)controller
    didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls
{
  self.completion(urls.firstObject);
}
- (void)documentPickerWasCancelled:(UIDocumentPickerViewController *)controller
{
  self.completion(nil);
}
@end

// The picker's delegate, alive while the picker is shown.
static RNGazeFolderPicker *sPicker;

static UIViewController *_Nullable topViewController(void)
{
  UIWindow *window = nil;
  for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
    if (![scene isKindOfClass:UIWindowScene.class]) continue;
    for (UIWindow *w in ((UIWindowScene *)scene).windows) {
      if (w.isKeyWindow) window = w;
    }
  }
  UIViewController *vc = window.rootViewController;
  while (vc.presentedViewController != nil) vc = vc.presentedViewController;
  return vc;
}

// The remembered folder, or nil. Refreshes a stale bookmark.
static NSURL *_Nullable folderURL(void)
{
  NSData *data = [NSUserDefaults.standardUserDefaults dataForKey:kBookmarkKey];
  if (data == nil) return nil;
  BOOL stale = NO;
  NSError *error = nil;
  NSURL *url = [NSURL URLByResolvingBookmarkData:data
                                         options:0
                                   relativeToURL:nil
                             bookmarkDataIsStale:&stale
                                           error:&error];
  if (url == nil) return nil;
  if (stale && [url startAccessingSecurityScopedResource]) {
    NSData *fresh = [url bookmarkDataWithOptions:0
                  includingResourceValuesForKeys:nil
                                   relativeToURL:nil
                                           error:nil];
    if (fresh != nil) {
      [NSUserDefaults.standardUserDefaults setObject:fresh forKey:kBookmarkKey];
    }
    [url stopAccessingSecurityScopedResource];
  }
  return url;
}

// Copies `source` to `destination` (replacing it) through a file
// coordinator, inside the folder's security scope. Nil or an error message.
static NSString *_Nullable coordinatedWrite(NSURL *folder, NSURL *destination,
                                            BOOL (^write)(NSURL *url, NSError **error))
{
  if (![folder startAccessingSecurityScopedResource]) {
    return @"No access to the save folder; choose it again.";
  }
  __block NSString *message = nil;
  NSError *coordinationError = nil;
  NSFileCoordinator *coordinator = [[NSFileCoordinator alloc] initWithFilePresenter:nil];
  [coordinator coordinateWritingItemAtURL:destination
                                  options:NSFileCoordinatorWritingForReplacing
                                    error:&coordinationError
                               byAccessor:^(NSURL *url) {
                                 NSError *error = nil;
                                 NSFileManager *fm = NSFileManager.defaultManager;
                                 [fm createDirectoryAtURL:url.URLByDeletingLastPathComponent
                                     withIntermediateDirectories:YES
                                                      attributes:nil
                                                           error:nil];
                                 if ([fm fileExistsAtPath:url.path]) {
                                   [fm removeItemAtURL:url error:nil];
                                 }
                                 if (!write(url, &error)) {
                                   message = error.localizedDescription ?: @"Could not write the file.";
                                 }
                               }];
  [folder stopAccessingSecurityScopedResource];
  if (coordinationError != nil) return coordinationError.localizedDescription;
  return message;
}

static dispatch_queue_t exportQueue(void)
{
  static dispatch_queue_t queue;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    queue = dispatch_queue_create("rngaze.export", DISPATCH_QUEUE_SERIAL);
  });
  return queue;
}

@implementation RNGazeExport

+ (void)pickFolderWithCompletion:(void (^)(NSString *_Nullable, NSString *_Nullable))completion
{
  dispatch_async(dispatch_get_main_queue(), ^{
    UIViewController *top = topViewController();
    if (top == nil) {
      completion(nil, @"No screen to show the folder picker on.");
      return;
    }
    UIDocumentPickerViewController *picker =
        [[UIDocumentPickerViewController alloc] initForOpeningContentTypes:@[ UTTypeFolder ]];
    picker.allowsMultipleSelection = NO;
    sPicker = [RNGazeFolderPicker new];
    sPicker.completion = ^(NSURL *url) {
      sPicker = nil;
      if (url == nil) {
        completion(nil, nil);
        return;
      }
      BOOL scoped = [url startAccessingSecurityScopedResource];
      NSError *error = nil;
      NSData *bookmark = [url bookmarkDataWithOptions:0
                       includingResourceValuesForKeys:nil
                                        relativeToURL:nil
                                                error:&error];
      if (scoped) [url stopAccessingSecurityScopedResource];
      if (bookmark == nil) {
        completion(nil, error.localizedDescription ?: @"Could not remember that folder.");
        return;
      }
      [NSUserDefaults.standardUserDefaults setObject:bookmark forKey:kBookmarkKey];
      completion(url.lastPathComponent, nil);
    };
    picker.delegate = sPicker;
    [top presentViewController:picker animated:YES completion:nil];
  });
}

+ (NSString *)folderName
{
  return folderURL().lastPathComponent;
}

+ (void)clearFolder
{
  [NSUserDefaults.standardUserDefaults removeObjectForKey:kBookmarkKey];
}

+ (void)writeText:(NSString *)text
             name:(NSString *)fileName
       completion:(void (^)(NSString *_Nullable))completion
{
  dispatch_async(exportQueue(), ^{
    NSURL *folder = folderURL();
    if (folder == nil) {
      completion(@"No save folder chosen.");
      return;
    }
    NSData *data = [text dataUsingEncoding:NSUTF8StringEncoding];
    NSURL *destination = [folder URLByAppendingPathComponent:fileName.lastPathComponent];
    completion(coordinatedWrite(folder, destination, ^BOOL(NSURL *url, NSError **error) {
      return [data writeToURL:url options:NSDataWritingAtomic error:error];
    }));
  });
}

+ (void)moveEyeCrops:(NSString *)name completion:(void (^)(NSString *_Nullable))completion
{
  dispatch_async(exportQueue(), ^{
    NSURL *folder = folderURL();
    if (folder == nil) {
      completion(@"No save folder chosen.");
      return;
    }
    NSString *file = [name.lastPathComponent stringByAppendingString:@".rngeye"];
    NSURL *docs = [NSFileManager.defaultManager URLsForDirectory:NSDocumentDirectory
                                                       inDomains:NSUserDomainMask]
                      .firstObject;
    NSURL *source = [[docs URLByAppendingPathComponent:@"eye-crops"]
        URLByAppendingPathComponent:file];
    if (![NSFileManager.defaultManager fileExistsAtPath:source.path]) {
      completion([NSString stringWithFormat:@"%@ is not on this phone.", file]);
      return;
    }
    NSURL *destination = [[folder URLByAppendingPathComponent:@"eye-crops"]
        URLByAppendingPathComponent:file];
    NSString *error =
        coordinatedWrite(folder, destination, ^BOOL(NSURL *url, NSError **err) {
          return [NSFileManager.defaultManager copyItemAtURL:source toURL:url error:err];
        });
    // The copy is complete: the phone's copy is no longer needed.
    if (error == nil) [NSFileManager.defaultManager removeItemAtURL:source error:nil];
    completion(error);
  });
}

@end
