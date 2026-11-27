/** Workout Live Activity: lock screen + Dynamic Island with set-logging buttons. */
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'widget',
  name: 'WorkoutLive',
  displayName: 'Fitsera Workout',
  bundleIdentifier: '.workoutlive',
  // Interactive Live Activity buttons need iOS 17.
  deploymentTarget: '17.0',
  colors: {
    $widgetBackground: '#111111',
    $accent: '#D4F25A',
  },
});
