// Runs the iOS tracker's iris code (ios/RNGazeIris.mm: the same input
// preparation and Core ML call as on the phone) on a recorded eye-crop file,
// so its iris centres can be compared with benchmarks/analysis/iris_detect.py.
//
// Build and run on a Mac:
//   clang++ -std=c++20 -fobjc-arc -O2 -I ios ios/RNGazeIris.mm \
//     benchmarks/native/iris_tool.mm -framework Foundation -framework CoreML \
//     -o /tmp/iris_tool
//   /tmp/iris_tool NAME.rngeye iris_landmark.mlpackage OUT.csv
//
// OUT.csv: t,lx,ly,rx,ry (mm from the crop centre, x right, y down; the
// user's left eye first), like the C columns of iris_detect.py's frames file.
#import "RNGazeIris.h"

#include <cstdio>
#include <cstring>
#include <vector>

int main(int argc, const char *argv[]) {
  @autoreleasepool {
    if (argc < 4) {
      fprintf(stderr, "usage: %s CROPS.rngeye MODEL.mlpackage OUT.csv\n", argv[0]);
      return 2;
    }
    FILE *f = fopen(argv[1], "rb");
    if (f == NULL) {
      perror(argv[1]);
      return 1;
    }
    char magic[8];
    uint32_t version = 0, size = 0;
    float meters = 0;
    if (fread(magic, 1, 8, f) != 8 || memcmp(magic, "RNGEYE1", 8) != 0 ||
        fread(&version, 4, 1, f) != 1 || fread(&size, 4, 1, f) != 1 ||
        fread(&meters, 4, 1, f) != 1) {
      fprintf(stderr, "%s: not an .rngeye file\n", argv[1]);
      return 1;
    }
    if (version != 1 || size != (uint32_t)rngaze::kIrisCropSize) {
      fprintf(stderr, "need version 1, %d px crops (got %u, %u)\n",
              rngaze::kIrisCropSize, version, size);
      return 1;
    }
    NSURL *package = [NSURL fileURLWithPath:@(argv[2])];
    NSError *error = nil;
    NSURL *compiled = [MLModel compileModelAtURL:package error:&error];
    RNGazeIrisNet *net =
        compiled ? [RNGazeIrisNet netWithCompiledModelAtURL:compiled] : nil;
    if (net == nil) {
      fprintf(stderr, "could not load %s: %s\n", argv[2],
              error.localizedDescription.UTF8String ?: "");
      return 1;
    }
    FILE *out = fopen(argv[3], "w");
    if (out == NULL) {
      perror(argv[3]);
      return 1;
    }
    fprintf(out, "t,lx,ly,rx,ry\n");
    const size_t pixels = (size_t)size * size;
    std::vector<uint8_t> crops(pixels * 2);
    // timestamp (8), camera (6 x 4), two eye geometries (2 x 36), pixels
    const size_t skip = 6 * 4 + 2 * 36;
    double t;
    int frames = 0, failed = 0;
    while (fread(&t, 8, 1, f) == 1) {
      if (fseek(f, (long)skip, SEEK_CUR) != 0 ||
          fread(crops.data(), 1, crops.size(), f) != crops.size()) {
        break;  // a cut-off last frame
      }
      simd_float2 l, r;
      bool ok = [net centre:crops.data() mirror:YES out:&l] &&
          [net centre:crops.data() + pixels mirror:NO out:&r];
      if (ok) {
        fprintf(out, "%.4f,%.4f,%.4f,%.4f,%.4f\n", t, l.x, l.y, r.x, r.y);
      } else {
        failed++;
      }
      frames++;
    }
    fclose(out);
    fclose(f);
    printf("%d frames, %d failed -> %s\n", frames, failed, argv[3]);
  }
  return 0;
}
