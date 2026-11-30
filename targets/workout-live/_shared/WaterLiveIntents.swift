// "Drink" on the water bottle Live Activity. In _shared so it's compiled into both the app
// and the widget: iOS runs a LiveActivityIntent in the app's process (launching it in the
// background if needed), so the app's water queue and the bottle update together.

import AppIntents
import Foundation

@available(iOS 17.0, *)
struct WaterDrinkIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Drink a glass of water"

  init() {}

  func perform() async throws -> some IntentResult {
    if let s = WaterStore.drink() {
      await WaterStore.push(s)
    }
    return .result()
  }
}
