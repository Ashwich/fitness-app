// Expo automatically loads EXPO_PUBLIC_* variables from .env file
const GOOGLE_IOS_URL_SCHEME =
  'com.googleusercontent.apps.732410775120-300ov04tjiphubomuavdmr431vf960r4';
// Firebase phone auth on iOS: when the silent-push check can't run, Firebase falls back
// to a reCAPTCHA web flow that returns to the app via this scheme (the "Encoded App ID",
// GOOGLE_APP_ID with ':' → '-'). Without it the OTP is never sent.
const FIREBASE_ENCODED_APP_ID = 'app-1-732410775120-ios-de07925c8f21b4e146b355';
// AdMob app IDs (banner ad units are in src/config/ads.js). AdMob apps are per platform:
// one for the Android app, one for the iOS app.
const ADMOB_ANDROID_APP_ID = 'ca-app-pub-7810835129313859~9128009300';
const ADMOB_IOS_APP_ID = 'ca-app-pub-7810835129313859~7556297941';

export default {
  expo: {
    name: 'Fitsera',
    slug: 'fitsera-app',
    owner: 'fitsera',
    version: '1.4.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'light',
    newArchEnabled: true,
    ios: {
      supportsTablet: true,
      bundleIdentifier: 'com.fitsera.app',
      // Sign in with Apple (App Review 4.8: needed next to Google sign-in).
      usesAppleSignIn: true,
      googleServicesFile: './GoogleService-Info.plist',
      infoPlist: {
        NSHealthShareUsageDescription:
          'Fitsera reads steps, heart rate, resting heart rate, HRV, blood oxygen, sleep and workouts from Apple Health — including data synced from your Apple Watch, Noise, boAt, Whoop or other wearable — to show your vitals and activity.',
        NSHealthUpdateUsageDescription:
          'Fitsera only reads your health data; it does not write anything to Apple Health.',
        ITSAppUsesNonExemptEncryption: false,
        UIBackgroundModes: ['remote-notification'],
        // Workout Live Activity on the lock screen / Dynamic Island (targets/workout-live).
        NSSupportsLiveActivities: true,
        CFBundleURLTypes: [
          {
            CFBundleURLSchemes: [GOOGLE_IOS_URL_SCHEME, FIREBASE_ENCODED_APP_ID],
          },
        ],
      },
      entitlements: {
        'com.apple.developer.healthkit': true,
        'com.apple.developer.healthkit.access': [],
        'aps-environment': 'production',
      },
    },
    android: {
      package: 'com.fitsera.app',
      versionCode: 2,
      googleServicesFile: './google-services.json',
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#FFFFFF',
      },
      // Health Connect read access (steps, vitals, sleep, workouts from any synced watch).
      permissions: [
        'android.permission.health.READ_STEPS',
        'android.permission.health.READ_DISTANCE',
        'android.permission.health.READ_ACTIVE_CALORIES_BURNED',
        'android.permission.health.READ_HEART_RATE',
        'android.permission.health.READ_RESTING_HEART_RATE',
        'android.permission.health.READ_HEART_RATE_VARIABILITY',
        'android.permission.health.READ_OXYGEN_SATURATION',
        'android.permission.health.READ_SLEEP',
        'android.permission.health.READ_EXERCISE',
        // Phone step counter for live walk / run tracking.
        'android.permission.ACTIVITY_RECOGNITION',
        // AdMob banner ads: Play requires this when the app declares it uses the advertising ID.
        'com.google.android.gms.permission.AD_ID',
      ],
      // Google Play only allows reading the photo library for photo apps. Saving the share
      // card goes through MediaStore (no permission) and profile photos use the system
      // photo picker, so these are never needed.
      blockedPermissions: [
        'android.permission.READ_MEDIA_IMAGES',
        'android.permission.READ_MEDIA_VIDEO',
        'android.permission.READ_MEDIA_AUDIO',
        'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
        'android.permission.ACCESS_MEDIA_LOCATION',
        'android.permission.RECORD_AUDIO',
        // From the default template; Fitsera never draws over other apps.
        'android.permission.SYSTEM_ALERT_WINDOW',
      ],
    },
    web: {
      favicon: './assets/favicon.png',
    },
    plugins: [
      '@react-native-firebase/app',
      '@react-native-firebase/auth',
      'expo-apple-authentication',
      [
        '@react-native-google-signin/google-signin',
        {
          iosUrlScheme: GOOGLE_IOS_URL_SCHEME,
        },
      ],
      [
        'expo-splash-screen',
        {
          // Plain cream launch screen; the animated logo intro plays right after
          // on the same background (see src/components/IntroSplash.jsx).
          backgroundColor: '#FFFFFF',
          // Transparent image: Android needs a splash drawable to link resources,
          // but the screen should stay plain cream until the logo animation plays.
          image: './assets/splash-blank.png',
          imageWidth: 1,
        },
      ],
      'expo-secure-store',
      [
        // Save a walk / run image to the gallery.
        'expo-media-library',
        {
          savePhotosPermission: 'Fitsera saves your walk and run images to your photos when you tap Save.',
          // Same text as the photo picker (profile photo); Android saves without any photo
          // permission (see the blocked permissions below).
          photosPermission: 'Fitsera opens your photos so you can choose a profile photo or a background for your activity image.',
          isAccessMediaLocationEnabled: false,
        },
      ],
      [
        // Walk / run route on the map. Android records through a foreground service with a
        // notification, so only "while using the app" location is needed (no background
        // location permission); iPhone uses the location background mode.
        'expo-location',
        {
          locationWhenInUsePermission:
            'Fitsera uses your location to draw your walk or run on the map, like a route tracker. It is only used while you record an activity.',
          locationAlwaysPermission:
            'Fitsera uses your location to draw your walk or run on the map, also while your phone is locked during the activity.',
          locationAlwaysAndWhenInUsePermission:
            'Fitsera uses your location to draw your walk or run on the map, also while your phone is locked during the activity.',
          isIosBackgroundLocationEnabled: true,
          isAndroidForegroundServiceEnabled: true,
          isAndroidBackgroundLocationEnabled: false,
        },
      ],
      [
        'expo-sensors',
        {
          motionPermission: 'Fitsera counts your steps during walks and runs you start in the app.',
        },
      ],
      [
        'expo-font',
        {
          // Inter Tight, embedded natively so fontFamily 'Inter Tight' + fontWeight works on both platforms
          ios: {
            fonts: [
              './assets/fonts/InterTight_400Regular.ttf',
              './assets/fonts/InterTight_500Medium.ttf',
              './assets/fonts/InterTight_600SemiBold.ttf',
              './assets/fonts/InterTight_700Bold.ttf',
            ],
          },
          android: {
            fonts: [
              {
                fontFamily: 'Inter Tight',
                fontDefinitions: [
                  { path: './assets/fonts/InterTight_400Regular.ttf', weight: 400 },
                  { path: './assets/fonts/InterTight_500Medium.ttf', weight: 500 },
                  { path: './assets/fonts/InterTight_600SemiBold.ttf', weight: 600 },
                  { path: './assets/fonts/InterTight_700Bold.ttf', weight: 700 },
                ],
              },
            ],
          },
        },
      ],
      '@react-native-community/datetimepicker',
      // Health Connect permission-rationale activity + permission delegate (Android only).
      'react-native-health-connect',
      'expo-sharing',
      [
        'expo-image-picker',
        {
          cameraPermission: 'Fitsera uses the camera to scan your gym attendance QR code and to take a profile photo.',
          photosPermission: 'Fitsera opens your photos so you can choose a profile photo or a background for your activity image.',
          microphonePermission: false,
        },
      ],
      '@bacons/apple-targets',
      // iOS 27 won't launch an app without the UIScene life cycle.
      [
        // Banner ads (src/components/ads/AdBanner.jsx).
        'react-native-google-mobile-ads',
        {
          androidAppId: ADMOB_ANDROID_APP_ID,
          iosAppId: ADMOB_IOS_APP_ID,
          // Google's ad network, so iPhone installs from ads can be measured.
          skAdNetworkItems: ['cstr6suwn9.skadnetwork'],
        },
      ],
      './plugins/withSceneLifecycle',
      'expo-status-bar',
      [
        'expo-notifications',
        {
          mode: 'production',
        },
      ],
      [
        'expo-build-properties',
        {
          ios: {
            useFrameworks: 'static',
            buildReactNativeFromSource: true,
          },
          android: {
            usesCleartextTraffic: false,
            // Health Connect requires Android 8.0+.
            minSdkVersion: 26,
          },
        },
      ],
    ],
    extra: {
      usersServiceUrl:
        process.env.EXPO_PUBLIC_USERS_SERVICE_URL ||
        'https://users-api.fitsera.in',
      gymServiceUrl:
        process.env.EXPO_PUBLIC_GYM_SERVICE_URL || 'https://api.fitsera.in',
      appName: process.env.EXPO_PUBLIC_APP_NAME || 'Fitsera',
      firebaseWebClientId:
        process.env.EXPO_PUBLIC_FIREBASE_WEB_CLIENT_ID ||
        '732410775120-1j5pp6sp4uh2ifrodu3s3o00ddurie2f.apps.googleusercontent.com',
      eas: {
        projectId: 'e9e012b4-6f25-46b5-ae89-d81eaa6358d6',
      },
    },
  },
};
