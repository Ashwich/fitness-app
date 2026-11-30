package com.fitsera.workoutlive

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** "Drink" on the bottle, and the reminder alarm. Only our own explicit intents reach this. */
class WaterReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      WaterNotifier.ACTION_DRINK -> {
        WaterStore.drink(context)
        WaterNotifier.show(context, alert = false)
        WorkoutLiveActivityModule.emitWater()
      }
      WaterNotifier.ACTION_REMIND -> {
        val s = WaterStore.load(context)
        if (s != null) WaterNotifier.show(context, alert = !s.goalReached)
        WaterAlarms.scheduleNext(context)
      }
    }
  }
}

/** After a restart or an app update: put the bottle back and re-arm the next reminder. */
class WaterBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    if (WaterStore.load(context) == null) return
    WaterNotifier.show(context, alert = false)
    WaterAlarms.scheduleNext(context)
  }
}
