Pod::Spec.new do |s|
  s.name           = 'TvDisplayMode'
  s.version        = '1.0.0'
  s.summary        = 'Detects active HDR output and Match Content status on Apple TV (tvOS)'
  s.description    = 'Local Expo module reading UIScreen EDR headroom and AVDisplayManager on tvOS.'
  s.license        = 'MIT'
  s.author         = 'Art Slideshow'
  s.homepage       = 'https://github.com/notbrent/art-slideshow'
  s.platforms      = {
    :ios => '16.4',
    :tvos => '16.4'
  }
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
