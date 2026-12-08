// Public header directory of the RNGaze Swift package (ios/Package.swift).
//
// RNGaze exposes no native API: apps use it from JavaScript, and React Native
// finds the module class by name. This header exists so the package has a
// dedicated public-headers directory. With `publicHeadersPath: "."`, SwiftPM
// treats ios/RNGaze.h as an umbrella header and then rejects any directory
// next to it (such as the .swiftpm folder Xcode creates).
#pragma once

#define RNGAZE_NATIVE_MODULE_NAME "RNGaze"
