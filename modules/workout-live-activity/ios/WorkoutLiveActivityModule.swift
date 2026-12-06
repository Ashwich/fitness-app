import ActivityKit
import ExpoModulesCore
import Foundation

public class WorkoutLiveActivityModule: Module {
  /// The running module, to tell the app about glasses logged from a notification.
  static weak var current: WorkoutLiveActivityModule?

  static func emitWater() {
    current?.sendEvent("onWater", [:])
  }

  public func definition() -> ModuleDefinition {
    Name("WorkoutLiveActivity")

    Events("onWater")

    OnCreate {
      WorkoutLiveActivityModule.current = self
    }

    // MARK: Water bottle (Live Activity + "Drink" on reminders)

    /// Save today's water (and the usual glass size) for the "Drink" buttons on the water
    /// reminders. Glasses logged outside the app that it hasn't read yet are added on top.
    /// Water is only shown when a reminder is due, so no bottle stays on the lock screen; one
    /// left running by an older version is ended.
    /// A bottle picture for one water reminder (file:// URL of a new PNG), or nil.
    Function("waterBottleImage") { (ml: Int, goalMl: Int, glassMl: Int) -> String? in
      WaterBottleImage.write(ml: ml, goalMl: goalMl, glassMl: glassMl)
    }

    AsyncFunction("waterSync") { (json: String) async -> String in
      guard let data = json.data(using: .utf8),
            var state = try? JSONDecoder().decode(WaterState.self, from: data) else {
        return "invalid"
      }
      state.ml += WaterStore.pendingMl(on: state.date)
      WaterStore.save(state)
      if #available(iOS 16.2, *) {
        for activity in Activity<WaterActivityAttributes>.activities {
          await activity.end(nil, dismissalPolicy: .immediate)
        }
      }
      return "ok"
    }

    /// Glasses logged from the lock screen / a reminder since the last call: [{ date, ml }].
    Function("waterTakeDrinks") { () -> String in
      WaterStore.takeDrinksJSON()
    }

    AsyncFunction("waterEnd") { () async in
      WaterStore.clear()
      if #available(iOS 16.2, *) {
        for activity in Activity<WaterActivityAttributes>.activities {
          await activity.end(nil, dismissalPolicy: .immediate)
        }
      }
    }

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
      _ = CardioLiveStore.takeActions()
      CardioLiveStore.save(cardio)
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
      // A button was pressed on the lock screen that the app hasn't read yet: don't undo it.
      if CardioLiveStore.hasActions() { return "pending" }
      CardioLiveStore.save(cardio)
      guard #available(iOS 16.2, *) else { return "unsupported" }
      let content = ActivityContent(state: cardio.contentState(), staleDate: nil)
      for activity in Activity<CardioActivityAttributes>.activities { await activity.update(content) }
      return "ok"
    }

    /// Lock screen presses since the last call, comma-separated ("pause,water"), or "".
    Function("cardioTakeAction") { () -> String in
      CardioLiveStore.takeActions().joined(separator: ",")
    }

    AsyncFunction("cardioEnd") { () async in
      CardioLiveStore.clear()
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
