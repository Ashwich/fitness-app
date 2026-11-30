import ExpoModulesCore
import ExpoNotifications
import UIKit
import UserNotifications

/// Identifier of the "Drink" button on water reminders (see src/services/notificationService.js).
let waterDrinkActionId = "fitsera.water.drink"

/**
 Handles "Drink" on a water reminder without opening the app: logs a glass, refreshes the
 bottle on the lock screen and tells the app if it's running. The button's notification
 category doesn't open the app, so iOS wakes it in the background just for this.
 */
final class WaterReminderDelegate: NotificationDelegate {
  static let shared = WaterReminderDelegate()

  func didReceive(_ response: UNNotificationResponse, completionHandler: @escaping () -> Void) -> Bool {
    guard response.actionIdentifier == waterDrinkActionId else { return false }
    let state = WaterStore.drink()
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
