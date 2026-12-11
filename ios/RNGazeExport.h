#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// Research data export: a folder outside the app (for example in iCloud
/// Drive, which syncs to a Mac) that collected data is saved to. The user
/// picks it once with the system folder picker; the choice is kept as a
/// security-scoped bookmark in NSUserDefaults, so later saves need no prompt.
@interface RNGazeExport : NSObject

/// Shows the folder picker. Calls back on the main queue with the folder's
/// name, or nil when cancelled (the previous folder is then kept).
+ (void)pickFolderWithCompletion:(void (^)(NSString *_Nullable name,
                                          NSString *_Nullable error))completion;

/// The remembered folder's name, or nil.
+ (nullable NSString *)folderName;

/// Forgets the folder.
+ (void)clearFolder;

/// Writes UTF-8 text to <folder>/<fileName>, replacing a file of that name.
/// Calls back on a background queue with nil or an error message.
+ (void)writeText:(NSString *)text
             name:(NSString *)fileName
       completion:(void (^)(NSString *_Nullable error))completion;

/// Moves Documents/eye-crops/<name>.rngeye to <folder>/eye-crops/, freeing
/// the space on the phone once the copy is complete. Calls back on a
/// background queue with nil or an error message.
+ (void)moveEyeCrops:(NSString *)name
          completion:(void (^)(NSString *_Nullable error))completion;

@end

NS_ASSUME_NONNULL_END
