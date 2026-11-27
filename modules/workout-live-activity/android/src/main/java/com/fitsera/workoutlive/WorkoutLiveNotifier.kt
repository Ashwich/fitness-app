package com.fitsera.workoutlive

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/**
 * The pinned "workout in progress" notification with the same controls as the iPhone
 * Live Activity: − weight +, − reps +, ✓ set done and next exercise. Buttons go to
 * [WorkoutLiveReceiver], which edits the saved workout and redraws this.
 */
object WorkoutLiveNotifier {
  const val CHANNEL = "workout-live-v2"
  private const val NOTIF_ID = 47021

  const val ACTION_WEIGHT_MINUS = "com.fitsera.workoutlive.WEIGHT_MINUS"
  const val ACTION_WEIGHT_PLUS = "com.fitsera.workoutlive.WEIGHT_PLUS"
  const val ACTION_REPS_MINUS = "com.fitsera.workoutlive.REPS_MINUS"
  const val ACTION_REPS_PLUS = "com.fitsera.workoutlive.REPS_PLUS"
  const val ACTION_DONE = "com.fitsera.workoutlive.DONE"
  const val ACTION_NEXT = "com.fitsera.workoutlive.NEXT"

  fun canPost(ctx: Context): Boolean = NotificationManagerCompat.from(ctx).areNotificationsEnabled()

  private fun ensureChannel(ctx: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(CHANNEL) != null) return
    // Default importance: shown on the lock screen and in the status bar, but silent and
    // never popping over the screen on each update.
    val ch = NotificationChannel(CHANNEL, "Workout in progress", NotificationManager.IMPORTANCE_DEFAULT)
    ch.setSound(null, null)
    ch.enableVibration(false)
    ch.setShowBadge(false)
    ch.lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
    nm.createNotificationChannel(ch)
  }

  private fun flags(): Int =
    PendingIntent.FLAG_UPDATE_CURRENT or
      (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)

  private fun action(ctx: Context, action: String, code: Int): PendingIntent {
    val intent = Intent(ctx, WorkoutLiveReceiver::class.java).setAction(action).setPackage(ctx.packageName)
    return PendingIntent.getBroadcast(ctx, code, intent, flags())
  }

  private fun openApp(ctx: Context): PendingIntent? {
    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return null
    launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
    return PendingIntent.getActivity(ctx, 47000, launch, flags())
  }

  @SuppressLint("MissingPermission")
  fun show(ctx: Context, w: LiveWorkout) {
    if (!canPost(ctx)) return
    ensureChannel(ctx)
    val v = w.view()
    val sub = if (v.finished) {
      "${v.doneCount}/${v.totalCount} exercises · open Fitsera to finish"
    } else {
      "Set ${v.setNumber} of ${v.setCount} · ${v.doneCount}/${v.totalCount} exercises"
    }
    val chip = if (v.finished) "Done" else "${v.weight} ${v.unit} × ${v.reps}"
    val base = SystemClock.elapsedRealtime() - (System.currentTimeMillis() - w.startedAt.toLong())

    val small = RemoteViews(ctx.packageName, R.layout.wl_notification_small)
    small.setTextViewText(R.id.wl_title, v.exercise)
    small.setTextViewText(R.id.wl_sub, sub)
    small.setTextViewText(R.id.wl_chip, chip)

    val big = RemoteViews(ctx.packageName, R.layout.wl_notification_big)
    big.setTextViewText(R.id.wl_title, v.exercise)
    big.setTextViewText(R.id.wl_sub, sub)
    big.setChronometer(R.id.wl_timer, base, null, true)
    if (v.finished) {
      big.setViewVisibility(R.id.wl_controls, View.GONE)
    } else {
      big.setViewVisibility(R.id.wl_controls, View.VISIBLE)
      big.setTextViewText(R.id.wl_weight_value, v.weight)
      big.setTextViewText(R.id.wl_weight_label, v.unit)
      big.setTextViewText(R.id.wl_reps_value, v.reps)
      big.setTextViewText(R.id.wl_reps_label, "reps")
      big.setOnClickPendingIntent(R.id.wl_weight_minus, action(ctx, ACTION_WEIGHT_MINUS, 1))
      big.setOnClickPendingIntent(R.id.wl_weight_plus, action(ctx, ACTION_WEIGHT_PLUS, 2))
      big.setOnClickPendingIntent(R.id.wl_reps_minus, action(ctx, ACTION_REPS_MINUS, 3))
      big.setOnClickPendingIntent(R.id.wl_reps_plus, action(ctx, ACTION_REPS_PLUS, 4))
      big.setOnClickPendingIntent(R.id.wl_done, action(ctx, ACTION_DONE, 5))
      big.setOnClickPendingIntent(R.id.wl_next, action(ctx, ACTION_NEXT, 6))
    }

    val builder = NotificationCompat.Builder(ctx, CHANNEL)
      .setSmallIcon(R.drawable.wl_ic_stat)
      .setColor(0xFF7A9A12.toInt())
      .setContentTitle(v.exercise)
      .setContentText(sub)
      .setStyle(NotificationCompat.DecoratedCustomViewStyle())
      .setCustomContentView(small)
      .setCustomBigContentView(big)
      .setCustomHeadsUpContentView(small)
      .setOngoing(true)
      .setAutoCancel(false)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setShowWhen(true)
      .setWhen(w.startedAt.toLong())
      .setUsesChronometer(true)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setCategory(NotificationCompat.CATEGORY_STATUS)
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
    openApp(ctx)?.let { builder.setContentIntent(it) }
    try {
      NotificationManagerCompat.from(ctx).notify(NOTIF_ID, builder.build())
    } catch (e: SecurityException) {
      // Notifications not allowed.
    }
  }

  fun cancel(ctx: Context) {
    NotificationManagerCompat.from(ctx).cancel(NOTIF_ID)
  }
}
