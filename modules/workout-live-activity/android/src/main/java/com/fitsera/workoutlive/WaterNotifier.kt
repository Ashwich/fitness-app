package com.fitsera.workoutlive

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import android.os.Build
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.RemoteInput
import kotlin.math.ceil
import kotlin.math.sin

/**
 * The water reminder: a dark card in the app's colours with a bottle lying on its side that
 * fills as water is logged, a lime "Drink" button for the usual glass, a second amount, and
 * "Other amount" to type any amount, all without opening the app.
 *
 * It only appears when a reminder is due (it pops up), never just because the app opened,
 * and it can be swiped away. After a drink it shows the new total and goes away on its own.
 */
object WaterNotifier {
  private const val CHANNEL_QUIET = "water-bottle"
  const val CHANNEL_ALERT = "water-reminder-v2"
  private const val NOTIF_ID = 47110

  const val ACTION_DRINK = "com.fitsera.workoutlive.WATER_DRINK"
  const val ACTION_DRINK_OTHER = "com.fitsera.workoutlive.WATER_DRINK_OTHER"
  const val ACTION_REMIND = "com.fitsera.workoutlive.WATER_REMIND"
  const val EXTRA_ML = "ml"
  const val KEY_AMOUNT = "water_ml"

  fun ensureChannels(ctx: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(CHANNEL_QUIET) == null) {
      val ch = NotificationChannel(CHANNEL_QUIET, "Water bottle", NotificationManager.IMPORTANCE_LOW)
      ch.description = "Today's water with a Drink button"
      ch.setShowBadge(false)
      ch.lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
      nm.createNotificationChannel(ch)
    }
    if (nm.getNotificationChannel(CHANNEL_ALERT) == null) {
      val ch = NotificationChannel(CHANNEL_ALERT, "Water reminders", NotificationManager.IMPORTANCE_HIGH)
      ch.description = "Pops up the water bottle when it's time to drink"
      ch.setShowBadge(false)
      ch.lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
      nm.createNotificationChannel(ch)
    }
  }

  private fun flags(): Int =
    PendingIntent.FLAG_UPDATE_CURRENT or
      (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)

  /** A Drink button for `ml` (each amount needs its own request code). */
  fun drinkIntent(ctx: Context, ml: Int, code: Int): PendingIntent {
    val i = Intent(ctx, WaterReceiver::class.java)
      .setAction(ACTION_DRINK)
      .setPackage(ctx.packageName)
      .putExtra(EXTRA_ML, ml)
    return PendingIntent.getBroadcast(ctx, code, i, flags())
  }

  /** "Other amount": a reply box for the ml (the intent must be mutable to carry the text). */
  fun otherAmountAction(ctx: Context): NotificationCompat.Action {
    val i = Intent(ctx, WaterReceiver::class.java).setAction(ACTION_DRINK_OTHER).setPackage(ctx.packageName)
    val mutable = PendingIntent.FLAG_UPDATE_CURRENT or
      (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
    val pi = PendingIntent.getBroadcast(ctx, 47115, i, mutable)
    val input = RemoteInput.Builder(KEY_AMOUNT).setLabel("Amount in ml, e.g. 300").build()
    return NotificationCompat.Action.Builder(R.drawable.wv_ic_drop, "Other amount", pi)
      .addRemoteInput(input)
      .setAllowGeneratedReplies(false)
      .build()
  }

  /**
   * Is the water notification on screen now? (Only then does an app sync redraw it.)
   * The always-pinned bottle from older versions is removed instead.
   */
  fun isShowing(ctx: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return false
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val n = try {
      nm.activeNotifications.firstOrNull { it.id == NOTIF_ID }
    } catch (e: Exception) {
      null
    } ?: return false
    if ((n.notification.flags and android.app.Notification.FLAG_ONGOING_EVENT) != 0) {
      cancel(ctx)
      return false
    }
    return true
  }

  private fun openApp(ctx: Context): PendingIntent? {
    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return null
    launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
    return PendingIntent.getActivity(ctx, 47112, launch, flags())
  }

  fun litres(ml: Int): String {
    var s = String.format(java.util.Locale.US, "%.2f", ml / 1000.0)
    while (s.endsWith("0")) s = s.dropLast(1)
    if (s.endsWith(".")) s = s.dropLast(1)
    return s
  }

  /**
   * Show or refresh the water card. `alert` = it's reminder time: pop up with a sound.
   * `loggedMl` = a drink was just logged from it: show the new total, then let it go.
   */
  @SuppressLint("MissingPermission")
  fun show(ctx: Context, alert: Boolean, loggedMl: Int? = null) {
    val s = WaterStore.load(ctx) ?: return
    if (!WorkoutLiveNotifier.canPost(ctx)) return
    ensureChannels(ctx)

    val title = when {
      loggedMl != null && s.goalReached -> "Logged $loggedMl ml · goal reached"
      loggedMl != null -> "Logged $loggedMl ml"
      s.goalReached -> "Water goal reached"
      alert -> "Time to drink water"
      else -> "Stay hydrated"
    }
    val left = ceil((s.goalMl - s.ml).coerceAtLeast(0) / s.glassMl.toDouble()).toInt()
    val sub = if (s.goalReached) {
      "${litres(s.ml)} of ${litres(s.goalMl)} L · well done"
    } else {
      "${litres(s.ml)} of ${litres(s.goalMl)} L · $left ${if (left == 1) "glass" else "glasses"} to go"
    }
    val button = "+${s.glassMl} ml"
    val alt = "+${s.altMl} ml"
    val fraction = s.ml / s.goalMl.toFloat()

    val small = RemoteViews(ctx.packageName, R.layout.wv_notification_small)
    small.setTextViewText(R.id.wv_title, title)
    small.setImageViewBitmap(R.id.wv_bottle, bottle(fraction, 560, 64))
    small.setTextViewText(R.id.wv_drink, "Drink ${s.glassMl} ml")
    small.setOnClickPendingIntent(R.id.wv_drink, drinkIntent(ctx, s.glassMl, 47111))

    val big = RemoteViews(ctx.packageName, R.layout.wv_notification_big)
    big.setTextViewText(R.id.wv_title, title)
    big.setTextViewText(R.id.wv_sub, sub)
    big.setImageViewBitmap(R.id.wv_bottle, bottle(fraction, 720, 120))
    big.setTextViewText(R.id.wv_drink, button)
    big.setOnClickPendingIntent(R.id.wv_drink, drinkIntent(ctx, s.glassMl, 47111))
    big.setTextViewText(R.id.wv_drink_alt, alt)
    big.setOnClickPendingIntent(R.id.wv_drink_alt, drinkIntent(ctx, s.altMl, 47116))

    val builder = NotificationCompat.Builder(ctx, if (alert) CHANNEL_ALERT else CHANNEL_QUIET)
      .setSmallIcon(R.drawable.wv_ic_drop)
      .setColor(0xFF3BA4FF.toInt())
      .setContentTitle(title)
      .setContentText(sub)
      .setStyle(NotificationCompat.DecoratedCustomViewStyle())
      .setCustomContentView(small)
      .setCustomBigContentView(big)
      .setCustomHeadsUpContentView(small)
      // Can be swiped away; it comes back at the next reminder.
      .setOngoing(false)
      .setAutoCancel(false)
      .setOnlyAlertOnce(!alert)
      .setSilent(!alert)
      .setShowWhen(false)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setCategory(if (alert) NotificationCompat.CATEGORY_REMINDER else NotificationCompat.CATEGORY_STATUS)
      .setPriority(if (alert) NotificationCompat.PRIORITY_HIGH else NotificationCompat.PRIORITY_LOW)
    openApp(ctx)?.let { builder.setContentIntent(it) }
    builder.addAction(otherAmountAction(ctx))
    // After a drink it has done its job: gone by itself in a few minutes.
    if (loggedMl != null) builder.setTimeoutAfter(5 * 60 * 1000L)
    try {
      NotificationManagerCompat.from(ctx).notify(NOTIF_ID, builder.build())
    } catch (e: SecurityException) {
      // Notifications not allowed.
    }
  }

  fun cancel(ctx: Context) {
    NotificationManagerCompat.from(ctx).cancel(NOTIF_ID)
  }

  /**
   * A bottle lying on its side, cap on the right: glass body with measuring marks, and
   * blue water filling from the left with a wavy surface.
   */
  private fun bottle(fraction: Float, w: Int, h: Int): Bitmap {
    val f = fraction.coerceIn(0f, 1f)
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val stroke = h * 0.05f
    val capW = h * 0.18f
    val neckW = h * 0.12f
    val bodyRight = w - capW - neckW
    val body = RectF(stroke / 2, stroke / 2, bodyRight, h - stroke / 2)
    val r = body.height() / 2.6f
    val shape = Path().apply { addRoundRect(body, r, r, Path.Direction.CW) }

    val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    fill.color = 0x1FFFFFFF
    c.drawPath(shape, fill)

    c.save()
    c.clipPath(shape)
    if (f > 0f) {
      val amp = h * 0.07f
      val edge = if (f >= 1f) body.right + amp * 2 else body.left + body.width() * f
      val water = Path().apply {
        moveTo(body.left, body.top)
        val steps = 16
        for (i in 0..steps) {
          val y = body.top + body.height() * i / steps
          val x = edge + amp * sin(i / steps.toFloat() * Math.PI.toFloat() * 3f)
          lineTo(x, y)
        }
        lineTo(body.left, body.bottom)
        close()
      }
      fill.shader = LinearGradient(0f, body.top, 0f, body.bottom, 0xFF5EB6FF.toInt(), 0xFF2563EB.toInt(), Shader.TileMode.CLAMP)
      c.drawPath(water, fill)
      fill.shader = null
      // Light catching the water.
      fill.color = 0x40FFFFFF
      c.drawRoundRect(RectF(body.left + r * 0.6f, body.top + body.height() * 0.18f, maxOf(body.left + r, edge - amp * 2), body.top + body.height() * 0.3f), h * 0.05f, h * 0.05f, fill)
    }
    // Measuring marks.
    fill.color = 0x55FFFFFF
    for (i in 1..3) {
      val x = body.left + body.width() * i / 4f
      c.drawRect(x - h * 0.012f, body.top + body.height() * 0.32f, x + h * 0.012f, body.bottom - body.height() * 0.32f, fill)
    }
    c.restore()

    val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = stroke
      color = 0x99FFFFFF.toInt()
    }
    c.drawPath(shape, line)
    // Neck and lime cap.
    fill.color = 0x99FFFFFF.toInt()
    c.drawRoundRect(RectF(bodyRight, h * 0.27f, bodyRight + neckW, h * 0.73f), h * 0.04f, h * 0.04f, fill)
    fill.color = 0xFFD4F25A.toInt()
    c.drawRoundRect(RectF(bodyRight + neckW, h * 0.18f, w.toFloat(), h * 0.82f), h * 0.07f, h * 0.07f, fill)
    return bmp
  }
}
