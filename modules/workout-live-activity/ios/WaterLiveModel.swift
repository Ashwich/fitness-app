// Copy of targets/workout-live/_shared/WaterLiveModel.swift for the native module.
// KEEP IN SYNC: ActivityKit matches the activity by type name, so both copies must be identical.
// (The widget and the app target compile the _shared copy; this pod compiles this one.)

import ActivityKit
import Foundation

// Stored in the app's own UserDefaults. The "Drink" buttons (Live Activity intent and the
// reminder's notification action) both run in the app's process, so no App Group is needed.
let waterLiveStateKey = "waterLive.state"
let waterLiveDrinksKey = "waterLive.drinks"

/// The water bottle on the lock screen / Dynamic Island.
@available(iOS 16.1, *)
struct WaterActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    var ml: Int
    var goalMl: Int
    var glassMl: Int
  }

  var startedAt: Date
}

/// Today's water as the app last sent it, plus drinks logged since.
struct WaterState: Codable {
  var date: String
  var ml: Int
  var goalMl: Int
  var glassMl: Int

  @available(iOS 16.1, *)
  func contentState() -> WaterActivityAttributes.ContentState {
    .init(ml: ml, goalMl: max(goalMl, 1), glassMl: glassMl)
  }
}

/// A glass logged outside the app, waiting for the app to add it to its water log.
struct WaterDrink: Codable {
  var date: String
  var ml: Int
}

enum WaterStore {
  static var defaults: UserDefaults { UserDefaults.standard }

  static func today() -> String {
    let f = DateFormatter()
    f.calendar = Calendar(identifier: .gregorian)
    f.locale = Locale(identifier: "en_US_POSIX")
    f.timeZone = TimeZone.current
    f.dateFormat = "yyyy-MM-dd"
    return f.string(from: Date())
  }

  static func load() -> WaterState? {
    guard let data = defaults.string(forKey: waterLiveStateKey)?.data(using: .utf8) else { return nil }
    return try? JSONDecoder().decode(WaterState.self, from: data)
  }

  static func save(_ s: WaterState) {
    guard let data = try? JSONEncoder().encode(s), let str = String(data: data, encoding: .utf8) else { return }
    defaults.set(str, forKey: waterLiveStateKey)
  }

  static func clear() {
    defaults.removeObject(forKey: waterLiveStateKey)
  }

  static func drinks() -> [WaterDrink] {
    guard let data = defaults.string(forKey: waterLiveDrinksKey)?.data(using: .utf8) else { return [] }
    return (try? JSONDecoder().decode([WaterDrink].self, from: data)) ?? []
  }

  static func saveDrinks(_ list: [WaterDrink]) {
    guard let data = try? JSONEncoder().encode(list), let str = String(data: data, encoding: .utf8) else { return }
    defaults.set(str, forKey: waterLiveDrinksKey)
  }

  /// Hand the waiting drinks to the app (and forget them here).
  static func takeDrinksJSON() -> String {
    let list = drinks()
    defaults.removeObject(forKey: waterLiveDrinksKey)
    guard let data = try? JSONEncoder().encode(list) else { return "[]" }
    return String(data: data, encoding: .utf8) ?? "[]"
  }

  /// Millilitres logged outside the app on `date` that the app hasn't read yet.
  static func pendingMl(on date: String) -> Int {
    drinks().filter { $0.date == date }.reduce(0) { $0 + $1.ml }
  }

  /// One drink (`ml`, or the person's usual glass): counted on the bottle and queued for the
  /// app. A new day starts the bottle at 0.
  @discardableResult
  static func drink(ml: Int? = nil) -> WaterState? {
    let day = today()
    var state = load()
    let glass = max(1, ml ?? state?.glassMl ?? 250)
    if state != nil, state!.date != day {
      state!.date = day
      state!.ml = 0
    }
    state?.ml += glass
    if let s = state { save(s) }
    var list = drinks()
    list.append(WaterDrink(date: day, ml: glass))
    saveDrinks(list)
    return state
  }

  /// Refresh every running water bottle.
  @available(iOS 16.2, *)
  static func push(_ s: WaterState) async {
    let content = ActivityContent(state: s.contentState(), staleDate: nil)
    for activity in Activity<WaterActivityAttributes>.activities {
      await activity.update(content)
    }
  }
}
