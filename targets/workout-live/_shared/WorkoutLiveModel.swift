// Shared between the app, the widget extension and modules/workout-live-activity.
// KEEP IN SYNC with modules/workout-live-activity/ios/WorkoutLiveModel.swift:
// ActivityKit matches the activity by type name, so the two copies must be identical.

import ActivityKit
import Foundation

// Stored in the app's own UserDefaults: the lock-screen buttons are LiveActivityIntents,
// which iOS runs in the app's process, so no App Group is needed. The widget only renders
// the ContentState it's given and never reads this.
let workoutLiveStateKey = "workoutLive.state"

@available(iOS 16.1, *)
struct WorkoutActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    var exercise: String
    var setNumber: Int
    var setCount: Int
    var weight: String
    var reps: String
    var unit: String
    var doneCount: Int
    var totalCount: Int
    var finished: Bool
  }

  var startedAt: Date
}

struct LiveSet: Codable {
  var weight: String
  var reps: String
  var done: Bool
}

/** The workout as the app writes it (see src/services/workoutLiveService.js). */
struct LiveWorkout: Codable {
  var startedAt: Double
  var unit: String
  var names: [String]
  var sets: [[LiveSet]]
  var done: [Int]
  var dirty: Bool?

  /// First unfinished exercise, and its first unticked set.
  func position() -> (ex: Int, set: Int)? {
    guard let ex = names.indices.first(where: { !done.contains($0) }) else { return nil }
    let list = ex < sets.count ? sets[ex] : []
    return (ex, list.firstIndex(where: { !$0.done }) ?? list.count)
  }

  /// Make sure the current set exists (copying the previous one's numbers).
  private mutating func ensureCurrent() -> (ex: Int, set: Int)? {
    guard let pos = position() else { return nil }
    while sets.count <= pos.ex { sets.append([]) }
    if pos.set >= sets[pos.ex].count {
      let prev = sets[pos.ex].last
      sets[pos.ex].append(LiveSet(weight: prev?.weight ?? "", reps: prev?.reps ?? "", done: false))
    }
    return pos
  }

  private static func number(_ s: String) -> Double {
    Double(s.replacingOccurrences(of: ",", with: ".")) ?? 0
  }

  private static func text(_ v: Double) -> String {
    v == v.rounded() ? String(Int(v)) : String(format: "%.1f", v)
  }

  mutating func adjustReps(_ delta: Int) {
    guard let pos = ensureCurrent() else { return }
    let reps = max(0, Int(LiveWorkout.number(sets[pos.ex][pos.set].reps)) + delta)
    sets[pos.ex][pos.set].reps = String(reps)
    dirty = true
  }

  mutating func adjustWeight(_ steps: Int) {
    guard let pos = ensureCurrent() else { return }
    let step = unit == "lb" ? 5.0 : 2.5
    let w = max(0, LiveWorkout.number(sets[pos.ex][pos.set].weight) + Double(steps) * step)
    sets[pos.ex][pos.set].weight = LiveWorkout.text(w)
    dirty = true
  }

  mutating func completeSet() {
    guard let pos = ensureCurrent() else { return }
    sets[pos.ex][pos.set].done = true
    if sets[pos.ex].allSatisfy({ $0.done }) && !done.contains(pos.ex) { done.append(pos.ex) }
    dirty = true
  }

  mutating func nextExercise() {
    guard let pos = position() else { return }
    if pos.ex < sets.count {
      sets[pos.ex] = sets[pos.ex].map { s in
        var s = s
        if !s.reps.isEmpty || !s.weight.isEmpty { s.done = true }
        return s
      }
    }
    if !done.contains(pos.ex) { done.append(pos.ex) }
    dirty = true
  }

  @available(iOS 16.1, *)
  func contentState() -> WorkoutActivityAttributes.ContentState {
    guard let pos = position() else {
      return .init(exercise: "All exercises done", setNumber: 0, setCount: 0, weight: "", reps: "",
                   unit: unit, doneCount: done.count, totalCount: names.count, finished: true)
    }
    let list = pos.ex < sets.count ? sets[pos.ex] : []
    let cur = pos.set < list.count ? list[pos.set] : list.last
    return .init(
      exercise: names[pos.ex],
      setNumber: pos.set + 1,
      setCount: max(list.count, pos.set + 1),
      weight: (cur?.weight ?? "").isEmpty ? "0" : cur!.weight,
      reps: (cur?.reps ?? "").isEmpty ? "0" : cur!.reps,
      unit: unit,
      doneCount: done.count,
      totalCount: names.count,
      finished: false
    )
  }
}

enum WorkoutLiveStore {
  static var defaults: UserDefaults? { UserDefaults.standard }

  static func loadJSON() -> String? { defaults?.string(forKey: workoutLiveStateKey) }

  static func load() -> LiveWorkout? {
    guard let data = loadJSON()?.data(using: .utf8) else { return nil }
    return try? JSONDecoder().decode(LiveWorkout.self, from: data)
  }

  static func save(_ w: LiveWorkout) {
    guard let data = try? JSONEncoder().encode(w), let s = String(data: data, encoding: .utf8) else { return }
    defaults?.set(s, forKey: workoutLiveStateKey)
  }

  static func clear() { defaults?.removeObject(forKey: workoutLiveStateKey) }

  /// Push the state to every running workout activity.
  @available(iOS 16.2, *)
  static func push(_ w: LiveWorkout) async {
    let content = ActivityContent(state: w.contentState(), staleDate: nil)
    for activity in Activity<WorkoutActivityAttributes>.activities {
      await activity.update(content)
    }
  }

  /// Change the saved workout and refresh the lock screen.
  @available(iOS 16.2, *)
  static func mutate(_ change: (inout LiveWorkout) -> Void) async {
    guard var w = load() else { return }
    change(&w)
    save(w)
    await push(w)
  }
}

// MARK: - Walk / run (see src/services/cardioLiveService.js)

@available(iOS 16.1, *)
struct CardioActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    var kind: String
    var timerStart: Date
    var elapsedSec: Int
    var steps: Int
    var km: String
    var kcal: Int
    var paused: Bool
    // A water reminder came during the walk: shown in the same Live Activity, with two
    // Drink amounts (one place on the lock screen, not two).
    var waterDue: Bool
    var waterText: String
    var glassMl: Int
    var altMl: Int
  }

  var startedAt: Date
}

/** The walk / run as the app sends it (the water fields are optional for older calls). */
struct LiveCardio: Codable {
  var kind: String
  var timerStart: Double
  var elapsedSec: Int
  var steps: Int
  var km: String
  var kcal: Int
  var paused: Bool
  var waterDue: Bool?
  var waterText: String?
  var glassMl: Int?
  var altMl: Int?

  @available(iOS 16.1, *)
  func contentState() -> CardioActivityAttributes.ContentState {
    .init(
      kind: kind,
      timerStart: Date(timeIntervalSince1970: timerStart / 1000),
      elapsedSec: elapsedSec,
      steps: steps,
      km: km,
      kcal: kcal,
      paused: paused,
      waterDue: waterDue ?? false,
      waterText: waterText ?? "",
      glassMl: glassMl ?? 250,
      altMl: altMl ?? 500
    )
  }

  static func decode(_ json: String) -> LiveCardio? {
    guard let data = json.data(using: .utf8) else { return nil }
    return try? JSONDecoder().decode(LiveCardio.self, from: data)
  }
}

let cardioLiveStateKey = "cardioLive.state"
let cardioLiveActionsKey = "cardioLive.actions"

/**
 The walk / run as last shown, and buttons pressed on the Live Activity that the app hasn't
 handled yet ("pause", "resume", "finish", "water"). The buttons run in the app's process,
 so the app's own UserDefaults are shared.
 */
enum CardioLiveStore {
  static var defaults: UserDefaults { UserDefaults.standard }

  static func load() -> LiveCardio? {
    guard let s = defaults.string(forKey: cardioLiveStateKey) else { return nil }
    return LiveCardio.decode(s)
  }

  static func save(_ c: LiveCardio) {
    guard let data = try? JSONEncoder().encode(c), let str = String(data: data, encoding: .utf8) else { return }
    defaults.set(str, forKey: cardioLiveStateKey)
  }

  static func clear() {
    defaults.removeObject(forKey: cardioLiveStateKey)
    defaults.removeObject(forKey: cardioLiveActionsKey)
  }

  static func addAction(_ a: String) {
    var list = defaults.stringArray(forKey: cardioLiveActionsKey) ?? []
    list.append(a)
    defaults.set(list, forKey: cardioLiveActionsKey)
  }

  static func hasActions() -> Bool {
    !(defaults.stringArray(forKey: cardioLiveActionsKey) ?? []).isEmpty
  }

  /// The waiting button presses, oldest first (and forget them).
  static func takeActions() -> [String] {
    let list = defaults.stringArray(forKey: cardioLiveActionsKey) ?? []
    defaults.removeObject(forKey: cardioLiveActionsKey)
    return list
  }

  @available(iOS 16.2, *)
  static func push(_ c: LiveCardio) async {
    let content = ActivityContent(state: c.contentState(), staleDate: nil)
    for activity in Activity<CardioActivityAttributes>.activities {
      await activity.update(content)
    }
  }

  /// Pause / Resume on the lock screen: the clock stops or restarts at once.
  static func setPaused(_ pause: Bool) async {
    guard var c = load() else { return }
    let now = Date().timeIntervalSince1970 * 1000
    if pause && !c.paused {
      c.elapsedSec = max(0, Int((now - c.timerStart) / 1000))
      c.paused = true
    } else if !pause && c.paused {
      c.timerStart = now - Double(c.elapsedSec) * 1000
      c.paused = false
    } else {
      return
    }
    save(c)
    addAction(pause ? "pause" : "resume")
    if #available(iOS 16.2, *) { await push(c) }
  }

  /// Water logged from the walk's Live Activity: the reminder row goes away.
  static func waterDone() async {
    guard var c = load() else { return }
    c.waterDue = false
    save(c)
    addAction("water")
    if #available(iOS 16.2, *) { await push(c) }
  }
}
