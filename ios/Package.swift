// swift-tools-version: 6.0
//
// Swift Package Manager manifest for react-native-gaze, used by apps that
// build with React Native's SwiftPM integration (`npx react-native spm`,
// React Native 0.87+). CocoaPods apps use RNGaze.podspec instead; keep the two
// in sync.
//
// React Native's autolinker treats this file as "self-managed" (it has no
// AUTO-GENERATED marker) and references this directory through a symlink at
// <app>/build/generated/autolinking/libs/RNGaze. SwiftPM resolves relative
// package paths against that symlink, so the two paths below are the same in
// every app:
//   ../../../../xcframeworks -> <app>/build/xcframeworks   (React Native)
//   ../../../ios             -> <app>/build/generated/ios  (app codegen)
//
// Not supported: the experimental remote mode (RN_SPM_REMOTE_URL). Under it,
// delete this file and run `npx react-native spm scaffold` to generate a
// manifest from the podspec instead.

import PackageDescription

let package = Package(
    name: "RNGaze",
    platforms: [.iOS("15.1")],
    products: [
        .library(name: "RNGaze", targets: ["RNGaze"]),
    ],
    dependencies: [
        .package(name: "ReactNative", path: "../../../../xcframeworks"),
        .package(name: "React-GeneratedCode", path: "../../../ios"),
    ],
    targets: [
        .target(
            name: "RNGaze",
            dependencies: [
                .product(name: "ReactHeaders", package: "ReactNative"),
                .product(name: "ReactNativeHeaders", package: "ReactNative"),
                .product(name: "ReactNativeDependenciesHeaders", package: "ReactNative"),
                .product(name: "ReactAppHeaders", package: "React-GeneratedCode"),
            ],
            path: ".",
            exclude: ["Package.swift"],
            sources: ["RNGaze.mm", "RNGazeTracker.mm", "RNGazeIris.mm", "RNGazeExport.mm"],
            // Precompiled Core ML models; keep in sync with the podspec's
            // resource_bundles.
            resources: [
                .copy("models/iris_landmark.mlmodelc"),
                .copy("models/eye_gaze.mlmodelc"),
            ],
            publicHeadersPath: "include",
            cSettings: [.headerSearchPath(".")],
            cxxSettings: [
                .headerSearchPath("."),
                // Must match the prebuilt React.framework's C++ ABI.
                .define("DEBUG", .when(configuration: .debug)),
                .define("NDEBUG", .when(configuration: .release)),
            ],
            linkerSettings: [
                .linkedFramework("UIKit"),
                .linkedFramework("Foundation"),
                .linkedFramework("ARKit"),
                .linkedFramework("AVFoundation"),
                .linkedFramework("CoreML"),
                .linkedFramework("UniformTypeIdentifiers"),
            ]
        ),
    ],
    cxxLanguageStandard: .cxx20
)
