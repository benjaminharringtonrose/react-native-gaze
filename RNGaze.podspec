require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

# CocoaPods integration. Apps that use Swift Package Manager (React Native
# 0.87+, `npx react-native spm`) use ios/Package.swift instead; keep the two in
# sync (sources, frameworks).
Pod::Spec.new do |s|
  s.name         = "RNGaze"
  s.version      = package["version"]
  s.summary      = package["description"]
  s.homepage     = package["homepage"]
  s.license      = package["license"]
  s.authors      = package["author"]

  s.platforms    = { :ios => min_ios_version_supported }
  s.source       = { :git => package["repository"]["url"].sub(/^git\+/, ""), :tag => "v#{s.version}" }

  # Objective-C++ only. React Native's SwiftPM autolinker cannot build a target
  # that mixes Swift and C-family sources, so do not add .swift files here.
  s.source_files = "ios/**/*.{h,mm}"
  s.private_header_files = "ios/**/*.h"
  s.frameworks   = "ARKit", "AVFoundation", "CoreML", "UniformTypeIdentifiers"
  # Precompiled Core ML models (iris_landmark, eye_gaze); keep in sync with
  # the resources in ios/Package.swift.
  s.resource_bundles = { "RNGazeModels" => ["ios/models/*.mlmodelc"] }

  install_modules_dependencies(s)
end
