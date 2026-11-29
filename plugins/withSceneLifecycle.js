/**
 * iOS 27 refuses to launch apps that don't use the UIScene life cycle
 * (crash in _UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption).
 * The Expo SDK 57 template still starts React Native from the app delegate, so:
 *  - AppDelegate conforms to ExpoReactNativeFactoryProvider and no longer makes the window,
 *  - SceneDelegate (Expo's ExpoAppSceneDelegate) makes the window and starts React Native,
 *  - Info.plist declares the scene configuration.
 * Throws if the AppDelegate doesn't look as expected, so a build can't silently ship without it.
 *
 * @react-native-firebase/app inserts FirebaseApp.configure() above `factory.startReactNative(`,
 * which this removes. Mod order isn't guaranteed, so if Firebase hasn't run yet the call is added
 * here (Firebase then sees it and leaves the file alone).
 */
const fs = require('fs');
const path = require('path');
const { withAppDelegate, withInfoPlist } = require('expo/config-plugins');

const WINDOW_LINE = /^[ \t]*window = UIWindow\(frame: UIScreen\.main\.bounds\)[ \t]*\r?\n/m;
const START_CALL = /^[ \t]*factory\.startReactNative\(\s*withModuleName:[^)]*\)[ \t]*\r?\n/m;
const SUPER_RETURN = /^([ \t]*)return super\.application\(application, didFinishLaunchingWithOptions: launchOptions\)/m;

function patchAppDelegate(src, { firebase = false } = {}) {
  if (src.includes('class SceneDelegate: ExpoAppSceneDelegate')) return src;
  if (
    !src.includes('class AppDelegate: ExpoAppDelegate {') ||
    !WINDOW_LINE.test(src) ||
    !START_CALL.test(src) ||
    !SUPER_RETURN.test(src)
  ) {
    throw new Error('[withSceneLifecycle] AppDelegate.swift has an unexpected shape; update the plugin.');
  }
  let out = src
    .replace('class AppDelegate: ExpoAppDelegate {', 'class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {')
    // The scene delegate creates the window and starts React Native into it.
    .replace(WINDOW_LINE, '')
    .replace(START_CALL, '');
  if (firebase && !out.includes('FirebaseApp.configure()')) {
    out = out.replace(/^(.*import Expo)$/m, '$1\nimport FirebaseCore');
    out = out.replace(SUPER_RETURN, '$1FirebaseApp.configure()\n\n$1return super.application(application, didFinishLaunchingWithOptions: launchOptions)');
  }
  return (
    out.trimEnd() +
    '\n\n// Creates the window and starts React Native (UIScene life cycle, required by iOS 27).\n' +
    'class SceneDelegate: ExpoAppSceneDelegate {}\n'
  );
}

function usesFirebase(projectRoot) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'));
    return Boolean({ ...pkg.dependencies, ...pkg.devDependencies }['@react-native-firebase/app']);
  } catch {
    return false;
  }
}

module.exports = function withSceneLifecycle(config) {
  config = withAppDelegate(config, (c) => {
    if (c.modResults.language !== 'swift') {
      throw new Error('[withSceneLifecycle] Expected a Swift AppDelegate.');
    }
    const firebase = usesFirebase(c.modRequest.projectRoot);
    c.modResults.contents = patchAppDelegate(c.modResults.contents, { firebase });
    return c;
  });
  config = withInfoPlist(config, (c) => {
    c.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'Default Configuration',
            UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).SceneDelegate',
          },
        ],
      },
    };
    return c;
  });
  return config;
};

module.exports.patchAppDelegate = patchAppDelegate;
