import ActivityKit
import ExpoModulesCore
import Foundation

public class WorkoutLiveActivityModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WorkoutLiveActivity")

    Function("isSupported") { () -> Bool in
      if #available(iOS 16.2, *) {
        return ActivityAuthorizationInfo().areActivitiesEnabled
      }
      return false
    }

    Function("getState") { () -> String? in
      WorkoutLiveStore.loadJSON()
    }

    /// Save the workout and start (or refresh) the Live Activity.
    /// Returns "dirty" without saving when the lock screen has changes the app hasn't read yet.
    AsyncFunction("sync") { (json: String, force: Bool) async -> String in
      if !force, let current = WorkoutLiveStore.load(), current.dirty == true {
        return "dirty"
      }
      guard let data = json.data(using: .utf8),
            let workout = try? JSONDecoder().decode(LiveWorkout.self, from: data) else {
        return "invalid"
      }
      WorkoutLiveStore.save(workout)
      guard #available(iOS 16.2, *) else { return "unsupported" }
      guard ActivityAuthorizationInfo().areActivitiesEnabled else { return "disabled" }

      let content = ActivityContent(state: workout.contentState(), staleDate: nil)
      let running = Activity<WorkoutActivityAttributes>.activities
      if running.isEmpty {
        let attributes = WorkoutActivityAttributes(startedAt: Date(timeIntervalSince1970: workout.startedAt / 1000))
        do {
          _ = try Activity.request(attributes: attributes, content: content, pushType: nil)
        } catch {
          return "error: \(error.localizedDescription)"
        }
      } else {
        for activity in running {
          await activity.update(content)
        }
      }
      return "ok"
    }

    /// Start the walk / run Live Activity (or refresh it if one is already showing).
    AsyncFunction("cardioStart") { (json: String) async -> String in
      guard let cardio = LiveCardio.decode(json) else { return "invalid" }
      guard #available(iOS 16.2, *) else { return "unsupported" }
      guard ActivityAuthorizationInfo().areActivitiesEnabled else { return "disabled" }
      let content = ActivityContent(state: cardio.contentState(), staleDate: nil)
      let running = Activity<CardioActivityAttributes>.activities
      if running.isEmpty {
        do {
          _ = try Activity.request(
            attributes: CardioActivityAttributes(startedAt: Date()),
            content: content,
            pushType: nil
          )
        } catch {
          return "error: \(error.localizedDescription)"
        }
      } else {
        for activity in running { await activity.update(content) }
      }
      return "ok"
    }

    AsyncFunction("cardioUpdate") { (json: String) async -> String in
      guard let cardio = LiveCardio.decode(json) else { return "invalid" }
      guard #available(iOS 16.2, *) else { return "unsupported" }
      let content = ActivityContent(state: cardio.contentState(), staleDate: nil)
      for activity in Activity<CardioActivityAttributes>.activities { await activity.update(content) }
      return "ok"
    }

    AsyncFunction("cardioEnd") { () async in
      if #available(iOS 16.2, *) {
        for activity in Activity<CardioActivityAttributes>.activities {
          await activity.end(nil, dismissalPolicy: .immediate)
        }
      }
    }

    AsyncFunction("end") { () async in
      WorkoutLiveStore.clear()
      if #available(iOS 16.2, *) {
        for activity in Activity<WorkoutActivityAttributes>.activities {
          await activity.end(nil, dismissalPolicy: .immediate)
        }
      }
    }
  }
}
