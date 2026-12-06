package com.fitsera.workoutlive

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * "Drink" buttons (a set amount, or "Other amount" typed in), and the reminder alarm.
 * Only our own explicit intents reach this.
 *
 * At reminder time the water notification pops up, or, during a walk / run, the walk
 * notification gets a water row instead (one notification, not two).
 */
class WaterReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      WaterNotifier.ACTION_DRINK -> {
        val ml = intent.getIntExtra(WaterNotifier.EXTRA_ML, 0).takeIf { it > 0 }
        drank(context, ml)
      }
      WaterNotifier.ACTION_DRINK_OTHER -> {
        val ml = typedWaterMl(intent)
        if (ml == null) {
          // Nothing sensible typed: redraw, so the reply box doesn't keep spinning.
          if (CardioStore.active(context)) CardioNotifier.show(context) else WaterNotifier.show(context, alert = false)
          return
        }
        drank(context, ml)
      }
      WaterNotifier.ACTION_REMIND -> {
        val s = WaterStore.load(context)
        if (s != null && !s.goalReached) {
          if (CardioStore.active(context)) CardioNotifier.waterDue(context) else WaterNotifier.show(context, alert = true)
        }
        WaterAlarms.scheduleNext(context)
      }
    }
  }

  private fun drank(context: Context, ml: Int?) {
    val amount = ml ?: WaterStore.load(context)?.glassMl ?: 250
    WaterStore.drink(context, amount)
    if (CardioStore.active(context)) {
      CardioNotifier.waterDone(context)
      WaterNotifier.cancel(context)
    } else {
      WaterNotifier.show(context, alert = false, loggedMl = amount)
    }
    WorkoutLiveActivityModule.emitWater()
  }
}

/** After a restart or an app update: re-arm the next water reminder (nothing is shown now). */
class WaterBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    if (WaterStore.load(context) == null) return
    WaterAlarms.scheduleNext(context)
  }
}
