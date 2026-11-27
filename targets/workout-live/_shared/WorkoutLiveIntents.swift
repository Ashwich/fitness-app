// Buttons on the workout Live Activity. These live in _shared so they're compiled into
// both the app and the widget: iOS runs a LiveActivityIntent in the app's process
// (launching it in the background if needed), which is what lets it update the activity.

import AppIntents
import Foundation

@available(iOS 17.0, *)
struct WorkoutCompleteSetIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Set done"

  init() {}

  func perform() async throws -> some IntentResult {
    await WorkoutLiveStore.mutate { $0.completeSet() }
    return .result()
  }
}

@available(iOS 17.0, *)
struct WorkoutNextExerciseIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Next exercise"

  init() {}

  func perform() async throws -> some IntentResult {
    await WorkoutLiveStore.mutate { $0.nextExercise() }
    return .result()
  }
}

@available(iOS 17.0, *)
struct WorkoutAdjustRepsIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Change reps"

  @Parameter(title: "Change")
  var delta: Int

  init() {}

  init(delta: Int) {
    self.delta = delta
  }

  func perform() async throws -> some IntentResult {
    let d = delta
    await WorkoutLiveStore.mutate { $0.adjustReps(d) }
    return .result()
  }
}

@available(iOS 17.0, *)
struct WorkoutAdjustWeightIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Change weight"

  @Parameter(title: "Steps")
  var steps: Int

  init() {}

  init(steps: Int) {
    self.steps = steps
  }

  func perform() async throws -> some IntentResult {
    let s = steps
    await WorkoutLiveStore.mutate { $0.adjustWeight(s) }
    return .result()
  }
}
