import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/**
 * Live workout on the lock screen: an iOS Live Activity (lock screen + Dynamic Island), or on
 * Android a styled pinned notification with the same buttons (android/ in this module).
 * null in Expo Go, on web, or in a build made before the module existed.
 * Android also emits 'onChange' when a set is logged from the notification.
 *
 *   isSupported(): boolean          Live Activities allowed on this iPhone (iOS 16.2+)
 *   sync(json, force): 'ok'|'dirty' save state + start/update the activity.
 *                                   'dirty' = sets were logged from the lock screen that the app
 *                                   hasn't read yet (nothing was overwritten; read them first)
 *   getState(): string | null       the shared state JSON
 *   end(): Promise<void>            end the activity and clear the state
 */
const Native =
  Platform.OS === 'ios' || Platform.OS === 'android' ? requireOptionalNativeModule('WorkoutLiveActivity') : null;
export default Native;
