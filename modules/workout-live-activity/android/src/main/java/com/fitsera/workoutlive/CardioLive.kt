package com.fitsera.workoutlive

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.RemoteInput
import org.json.JSONObject
import java.text.NumberFormat
import java.util.Locale

/**
 * The walk / run in the notification shade and on the lock screen, like the iPhone Live
 * Activity: the clock ticks by itself (a native chronometer, so it keeps going while the app
 * sleeps), with steps / km / kcal that the app refreshes every few seconds, and Pause /
 * Resume and Finish buttons.
 *
 * A water reminder that comes during the walk joins this notification instead of showing a
 * second one: a blue row with two Drink amounts (and "Other amount" to type one).
 */
data class CardioState(
  var kind: String,
  var timerStart: Double,
  var elapsedSec: Long,
  var steps: Long,
  var km: String,
  var kcal: Long,
  var paused: Boolean,
  var waterDue: Boolean = false,
  var alertNext: Boolean = false,
) {
  fun toJson(): String = JSONObject()
    .put("kind", kind)
    .put("timerStart", timerStart)
    .put("elapsedSec", elapsedSec)
    .put("steps", steps)
    .put("km", km)
    .put("kcal", kcal)
    .put("paused", paused)
    .put("waterDue", waterDue)
    .put("alertNext", alertNext)
    .toString()

  companion object {
    fun parse(s: String?): CardioState? {
      if (s == null) return null
      return try {
      val o = JSONObject(s)
      CardioState(
        o.optString("kind", "Walk"),
        o.optDouble("timerStart", System.currentTimeMillis().toDouble()),
        o.optLong("elapsedSec"),
        o.optLong("steps"),
        o.optString("km", "0.00"),
        o.optLong("kcal"),
        o.optBoolean("paused"),
        o.optBoolean("waterDue"),
        o.optBoolean("alertNext"),
      )
      } catch (e: Exception) {
        null
      }
    }
  }
}

/** The walk / run as the app last sent it, and a button press the app hasn't handled yet. */
object CardioStore {
  private const val PREFS = "fitsera_cardio_live"
  private const val KEY = "state"
  private const val KEY_ACTION = "action"

  private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun load(ctx: Context): CardioState? = CardioState.parse(prefs(ctx).getString(KEY, null))

  fun active(ctx: Context): Boolean = load(ctx) != null

  fun save(ctx: Context, s: CardioState) {
    prefs(ctx).edit().putString(KEY, s.toJson()).commit()
  }

  fun clear(ctx: Context) {
    prefs(ctx).edit().remove(KEY).remove(KEY_ACTION).commit()
  }

  fun setAction(ctx: Context, action: String) {
    prefs(ctx).edit().putString(KEY_ACTION, action).commit()
  }

  /** "pause" | "resume" | "open" | "finish" | "" (and forget it). */
  fun takeAction(ctx: Context): String {
    val a = prefs(ctx).getString(KEY_ACTION, "") ?: ""
    if (a.isNotEmpty()) prefs(ctx).edit().remove(KEY_ACTION).commit()
    return a
  }

  /** Take the app's numbers, keeping what only this side knows (a water reminder due). */
  fun update(ctx: Context, json: String): CardioState? {
    val next = CardioState.parse(json) ?: return null
    load(ctx)?.let {
      next.waterDue = it.waterDue
      next.alertNext = it.alertNext
    }
    save(ctx, next)
    return next
  }
}

object CardioNotifier {
  private const val NOTIF_ID = 47030

  const val ACTION_PAUSE = "com.fitsera.workoutlive.CARDIO_PAUSE"
  const val ACTION_RESUME = "com.fitsera.workoutlive.CARDIO_RESUME"
  const val EXTRA_OPEN = "fitsera_cardio"

  private fun flags(): Int =
    PendingIntent.FLAG_UPDATE_CURRENT or
      (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)

  private fun action(ctx: Context, action: String, code: Int): PendingIntent {
    val i = Intent(ctx, CardioReceiver::class.java).setAction(action).setPackage(ctx.packageName)
    return PendingIntent.getBroadcast(ctx, code, i, flags())
  }

  /** Opens the app; the module sees the extra and the app goes to the walk / run screen. */
  private fun openApp(ctx: Context, what: String, code: Int): PendingIntent? {
    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return null
    launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
    launch.putExtra(EXTRA_OPEN, what)
    return PendingIntent.getActivity(ctx, code, launch, flags())
  }

  private fun number(n: Long): String = NumberFormat.getIntegerInstance(Locale.forLanguageTag("en-IN")).format(n)

  @SuppressLint("MissingPermission")
  fun show(ctx: Context) {
    val s = CardioStore.load(ctx) ?: return
    if (!WorkoutLiveNotifier.canPost(ctx)) return
    WaterNotifier.ensureChannels(ctx)
    WorkoutLiveNotifier.ensureChannel(ctx)

    val water = if (s.waterDue) WaterStore.load(ctx) else null
    val alert = s.alertNext
    if (alert) {
      s.alertNext = false
      CardioStore.save(ctx, s)
    }

    val title = "${s.kind} ${if (s.paused) "paused" else "in progress"}"
    // Rides have no steps.
    val sub = if (s.steps > 0) "${number(s.steps)} steps · ${s.km} km · ${s.kcal} kcal" else "${s.km} km · ${s.kcal} kcal"
    val nowElapsed = if (s.paused) s.elapsedSec * 1000 else System.currentTimeMillis() - s.timerStart.toLong()
    val base = SystemClock.elapsedRealtime() - nowElapsed.coerceAtLeast(0)

    val small = RemoteViews(ctx.packageName, R.layout.cv_notification_small)
    small.setTextViewText(R.id.cv_title, if (water != null) "$title · time to drink water" else title)
    small.setTextViewText(R.id.cv_sub, sub)
    small.setChronometer(R.id.cv_timer, base, null, !s.paused)

    val big = RemoteViews(ctx.packageName, R.layout.cv_notification_big)
    big.setTextViewText(R.id.cv_title, title)
    big.setChronometer(R.id.cv_timer, base, null, !s.paused)
    big.setTextViewText(R.id.cv_steps, number(s.steps))
    big.setTextViewText(R.id.cv_km, s.km)
    big.setTextViewText(R.id.cv_kcal, s.kcal.toString())
    big.setTextViewText(R.id.cv_pause, if (s.paused) "Resume" else "Pause")
    big.setOnClickPendingIntent(
      R.id.cv_pause,
      if (s.paused) action(ctx, ACTION_RESUME, 47033) else action(ctx, ACTION_PAUSE, 47034),
    )
    openApp(ctx, "finish", 47032)?.let { big.setOnClickPendingIntent(R.id.cv_finish, it) }

    if (water != null) {
      big.setViewVisibility(R.id.cv_water, View.VISIBLE)
      big.setTextViewText(
        R.id.cv_water_text,
        "Time to drink water\n${WaterNotifier.litres(water.ml)} of ${WaterNotifier.litres(water.goalMl)} L",
      )
      big.setTextViewText(R.id.cv_drink_a, "+${water.glassMl} ml")
      big.setOnClickPendingIntent(R.id.cv_drink_a, WaterNotifier.drinkIntent(ctx, water.glassMl, 47113))
      big.setTextViewText(R.id.cv_drink_b, "+${water.altMl} ml")
      big.setOnClickPendingIntent(R.id.cv_drink_b, WaterNotifier.drinkIntent(ctx, water.altMl, 47114))
    } else {
      big.setViewVisibility(R.id.cv_water, View.GONE)
    }

    val builder = NotificationCompat.Builder(ctx, if (alert) WaterNotifier.CHANNEL_ALERT else WorkoutLiveNotifier.CHANNEL)
      .setSmallIcon(R.drawable.wl_ic_stat)
      .setColor(0xFF7A9A12.toInt())
      .setContentTitle(title)
      .setContentText(sub)
      .setStyle(NotificationCompat.DecoratedCustomViewStyle())
      .setCustomContentView(small)
      .setCustomBigContentView(big)
      .setCustomHeadsUpContentView(small)
      .setOngoing(true)
      .setAutoCancel(false)
      .setOnlyAlertOnce(!alert)
      .setSilent(!alert)
      .setShowWhen(false)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setCategory(if (alert) NotificationCompat.CATEGORY_REMINDER else NotificationCompat.CATEGORY_STATUS)
      .setPriority(if (alert) NotificationCompat.PRIORITY_HIGH else NotificationCompat.PRIORITY_DEFAULT)
    openApp(ctx, "open", 47031)?.let { builder.setContentIntent(it) }
    if (water != null) builder.addAction(WaterNotifier.otherAmountAction(ctx))
    try {
      NotificationManagerCompat.from(ctx).notify(NOTIF_ID, builder.build())
    } catch (e: SecurityException) {
      // Notifications not allowed.
    }
  }

  fun cancel(ctx: Context) {
    NotificationManagerCompat.from(ctx).cancel(NOTIF_ID)
  }

  /** Pause / resume right here (the clock stops at once), then tell the app. */
  fun apply(ctx: Context, pause: Boolean) {
    val s = CardioStore.load(ctx) ?: return
    if (pause && !s.paused) {
      s.elapsedSec = ((System.currentTimeMillis() - s.timerStart.toLong()) / 1000).coerceAtLeast(0)
      s.paused = true
    } else if (!pause && s.paused) {
      s.timerStart = (System.currentTimeMillis() - s.elapsedSec * 1000).toDouble()
      s.paused = false
    } else {
      return
    }
    CardioStore.save(ctx, s)
    show(ctx)
  }

  /** A water reminder came during the walk: show it in this notification, popping up once. */
  fun waterDue(ctx: Context) {
    val s = CardioStore.load(ctx) ?: return
    s.waterDue = true
    s.alertNext = true
    CardioStore.save(ctx, s)
    WaterNotifier.cancel(ctx)
    show(ctx)
  }

  /** Water logged from the notification: the reminder row goes away. */
  fun waterDone(ctx: Context) {
    val s = CardioStore.load(ctx) ?: return
    s.waterDue = false
    CardioStore.save(ctx, s)
    show(ctx)
  }
}

/** Pause / Resume on the walk / run notification. Only our own explicit intents reach this. */
class CardioReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val pause = when (intent.action) {
      CardioNotifier.ACTION_PAUSE -> true
      CardioNotifier.ACTION_RESUME -> false
      else -> return
    }
    if (!CardioStore.active(context)) {
      CardioNotifier.cancel(context)
      return
    }
    CardioNotifier.apply(context, pause)
    // Kept until the app handles it (it may be asleep or closed).
    CardioStore.setAction(context, if (pause) "pause" else "resume")
    WorkoutLiveActivityModule.emitCardio()
  }
}

/** "Other amount" typed on a water notification: "300", "300 ml", "0.5 l" → ml (10 ml to 3 L). */
fun waterMlFrom(text: CharSequence?): Int? {
  val t = text?.toString()?.lowercase(Locale.US)?.replace(',', '.')?.trim() ?: return null
  val digits = t.takeWhile { it.isDigit() || it == '.' }
  val v = digits.toDoubleOrNull() ?: return null
  if (v <= 0) return null
  val litres = t.contains("l") && !t.contains("ml")
  val ml = Math.round(if (litres || v <= 5) v * 1000 else v).toInt()
  return if (ml in 10..3000) ml else null
}

/** The typed amount from a RemoteInput reply, or null. */
fun typedWaterMl(intent: Intent): Int? =
  waterMlFrom(RemoteInput.getResultsFromIntent(intent)?.getCharSequence(WaterNotifier.KEY_AMOUNT))
