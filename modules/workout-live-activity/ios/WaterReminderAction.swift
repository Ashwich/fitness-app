import ExpoModulesCore
import ExpoNotifications
import UIKit
import UserNotifications

/// Buttons on water reminders (see src/services/notificationService.js):
///   fitsera.water.drink        the person's usual glass
///   fitsera.water.drink.500    a set amount in ml
///   fitsera.water.custom       "Other amount": they type the ml
let waterDrinkActionId = "fitsera.water.drink"
let waterCustomActionId = "fitsera.water.custom"

/// "300", "300 ml", "0.5 l" → millilitres (10 ml to 3 litres), else nil.
func waterMl(from text: String) -> Int? {
  let t = text.lowercased().replacingOccurrences(of: ",", with: ".").trimmingCharacters(in: .whitespaces)
  let digits = t.prefix { "0123456789.".contains($0) }
  guard let v = Double(digits), v > 0 else { return nil }
  let litres = t.contains("l") && !t.contains("ml")
  let ml = Int((litres || v <= 5 ? v * 1000 : v).rounded())
  return (10...3000).contains(ml) ? ml : nil
}

/**
 Handles "Drink" on a water reminder without opening the app: logs a glass, refreshes the
 bottle on the lock screen and tells the app if it's running. The button's notification
 category doesn't open the app, so iOS wakes it in the background just for this.
 */
final class WaterReminderDelegate: NotificationDelegate {
  static let shared = WaterReminderDelegate()

  func didReceive(_ response: UNNotificationResponse, completionHandler: @escaping () -> Void) -> Bool {
    let id = response.actionIdentifier
    var ml: Int? = nil
    if id == waterDrinkActionId {
      ml = nil
    } else if id.hasPrefix(waterDrinkActionId + ".") {
      guard let v = Int(id.dropFirst(waterDrinkActionId.count + 1)), v > 0 else { return false }
      ml = v
    } else if id == waterCustomActionId {
      // Nothing (or nonsense) typed: handled, nothing logged.
      guard let text = (response as? UNTextInputNotificationResponse)?.userText,
            let v = waterMl(from: text) else { return true }
      ml = v
    } else {
      return false
    }
    let state = WaterStore.drink(ml: ml)
    if #available(iOS 16.2, *), let s = state {
      // Keep the process alive long enough to refresh the Live Activity.
      let bg = BackgroundTask()
      bg.begin()
      Task {
        await WaterStore.push(s)
        bg.end()
      }
    }
    DispatchQueue.main.async { WorkoutLiveActivityModule.emitWater() }
    // Handled: expo-notifications must not treat it as "the app was opened from this".
    return true
  }
}

/// A background-task id that a Task can end (a captured `var` can't be used there).
private final class BackgroundTask: @unchecked Sendable {
  private let lock = NSLock()
  private var id: UIBackgroundTaskIdentifier = .invalid

  func begin() {
    let newId = UIApplication.shared.beginBackgroundTask { [weak self] in self?.end() }
    lock.lock()
    id = newId
    lock.unlock()
  }

  func end() {
    lock.lock()
    let current = id
    id = .invalid
    lock.unlock()
    if current != .invalid { UIApplication.shared.endBackgroundTask(current) }
  }
}

/**
 Registers the delegate while the app launches, before the JavaScript side exists, so the
 button also works when iOS starts Fitsera in the background to handle it.
 */
public class WaterLiveAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    NotificationCenterManager.shared.addDelegate(WaterReminderDelegate.shared)
    return true
  }
}
