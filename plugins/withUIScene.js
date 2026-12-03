const { withAppDelegate, withInfoPlist } = require('expo/config-plugins');

/**
 * Adopts UIKit's UIScene lifecycle using Expo SDK 57's ExpoAppSceneDelegate,
 * which is required by tvOS 27 / iOS 27 SDKs at launch.
 */
function withUIScene(config) {
  config = withInfoPlist(config, (cfg) => {
    cfg.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'Default Configuration',
            UISceneDelegateClassName: 'EXExpoAppSceneDelegate',
          },
        ],
      },
    };
    return cfg;
  });

  config = withAppDelegate(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes('ExpoReactNativeFactoryProvider')) {
      const decl = 'class AppDelegate: ExpoAppDelegate {';
      if (!contents.includes(decl)) {
        throw new Error(`withUIScene: expected "${decl}" in AppDelegate.swift`);
      }
      contents = contents.replace(decl, 'class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {');
    }

    const legacyWindowPattern =
      /\n#if os\(iOS\) \|\| os\(tvOS\)\n\s*window = UIWindow\(frame: UIScreen\.main\.bounds\)\n\s*factory\.startReactNative\([\s\S]*?#endif\n/;
    if (contents.includes('UIWindow(frame: UIScreen.main.bounds)')) {
      if (!legacyWindowPattern.test(contents)) {
        throw new Error('withUIScene: found legacy UIWindow setup in AppDelegate.swift but pattern did not match');
      }
      contents = contents.replace(legacyWindowPattern, '\n');
    }

    cfg.modResults.contents = contents;
    return cfg;
  });

  return config;
}

module.exports = withUIScene;
