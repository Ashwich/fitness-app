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
import kotlin.math.ceil
import kotlin.math.sin

/**
 * The pinned water bottle: a dark card in the app's colours with a bottle lying on its
 * side that fills as glasses are logged, and a lime "Drink" button that logs one without
 * opening the app. At reminder times it pops up (heads-up); otherwise it sits quietly.
 */
object WaterNotifier {
  private const val CHANNEL_QUIET = "water-bottle"
  private const val CHANNEL_ALERT = "water-reminder-v2"
  private const val NOTIF_ID = 47110

  const val ACTION_DRINK = "com.fitsera.workoutlive.WATER_DRINK"
  const val ACTION_REMIND = "com.fitsera.workoutlive.WATER_REMIND"

  private fun ensureChannels(ctx: Context) {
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

  private fun drinkIntent(ctx: Context): PendingIntent {
    val i = Intent(ctx, WaterReceiver::class.java).setAction(ACTION_DRINK).setPackage(ctx.packageName)
    return PendingIntent.getBroadcast(ctx, 47111, i, flags())
  }

  private fun openApp(ctx: Context): PendingIntent? {
    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return null
    launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
    return PendingIntent.getActivity(ctx, 47112, launch, flags())
  }

  private fun litres(ml: Int): String {
    var s = String.format(java.util.Locale.US, "%.2f", ml / 1000.0)
    while (s.endsWith("0")) s = s.dropLast(1)
    if (s.endsWith(".")) s = s.dropLast(1)
    return s
  }

  /** Show or refresh the bottle. `alert` = it's reminder time: pop up with a sound. */
  @SuppressLint("MissingPermission")
  fun show(ctx: Context, alert: Boolean) {
    val s = WaterStore.load(ctx) ?: return
    if (!WorkoutLiveNotifier.canPost(ctx)) return
    ensureChannels(ctx)

    val title = if (s.goalReached) "Water goal reached" else if (alert) "Time to drink water" else "Stay hydrated"
    val left = ceil((s.goalMl - s.ml).coerceAtLeast(0) / s.glassMl.toDouble()).toInt()
    val sub = if (s.goalReached) {
      "${litres(s.ml)} of ${litres(s.goalMl)} L · well done"
    } else {
      "${litres(s.ml)} of ${litres(s.goalMl)} L · $left ${if (left == 1) "glass" else "glasses"} to go"
    }
    val button = "Drink ${s.glassMl} ml"
    val fraction = s.ml / s.goalMl.toFloat()

    val small = RemoteViews(ctx.packageName, R.layout.wv_notification_small)
    small.setTextViewText(R.id.wv_title, title)
    small.setImageViewBitmap(R.id.wv_bottle, bottle(fraction, 560, 64))
    small.setTextViewText(R.id.wv_drink, button)
    small.setOnClickPendingIntent(R.id.wv_drink, drinkIntent(ctx))

    val big = RemoteViews(ctx.packageName, R.layout.wv_notification_big)
    big.setTextViewText(R.id.wv_title, title)
    big.setTextViewText(R.id.wv_sub, sub)
    big.setImageViewBitmap(R.id.wv_bottle, bottle(fraction, 720, 120))
    big.setTextViewText(R.id.wv_drink, button)
    big.setOnClickPendingIntent(R.id.wv_drink, drinkIntent(ctx))

    val builder = NotificationCompat.Builder(ctx, if (alert) CHANNEL_ALERT else CHANNEL_QUIET)
      .setSmallIcon(R.drawable.wv_ic_drop)
      .setColor(0xFF3BA4FF.toInt())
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
      .setPriority(if (alert) NotificationCompat.PRIORITY_HIGH else NotificationCompat.PRIORITY_LOW)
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
