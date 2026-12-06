package com.fitsera.workoutlive

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Today's water as the app last sent it (plus drinks logged from the notification since).
 * glassMl = the person's usual glass, altMl = the second button (e.g. a bottle).
 */
data class WaterState(var date: String, var ml: Int, var goalMl: Int, var glassMl: Int, var altMl: Int) {
  fun toJson(): String =
    JSONObject().put("date", date).put("ml", ml).put("goalMl", goalMl).put("glassMl", glassMl).put("altMl", altMl).toString()

  val goalReached: Boolean get() = ml >= goalMl

  companion object {
    fun from(o: JSONObject): WaterState {
      val glass = o.optInt("glassMl", 250).coerceIn(10, 3000)
      return WaterState(
        o.getString("date"),
        o.optInt("ml"),
        o.optInt("goalMl", 3000).coerceAtLeast(1),
        glass,
        o.optInt("altMl", if (glass < 500) 500 else 250).coerceIn(10, 3000),
      )
    }

    fun parse(s: String?): WaterState? {
      if (s == null) return null
      return try {
        from(JSONObject(s))
      } catch (e: Exception) {
        null
      }
    }
  }
}

/**
 * The water bottle's saved state, the glasses logged from the notification that the app
 * hasn't read yet ([{ date, ml }]), and today's reminder times.
 */
object WaterStore {
  private const val PREFS = "fitsera_water_live"
  private const val KEY_STATE = "state"
  private const val KEY_DRINKS = "drinks"
  private const val KEY_TIMES = "remindAt"

  private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun today(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())

  /** The saved state, moved on to today if the day has changed (the bottle starts empty). */
  fun load(ctx: Context): WaterState? {
    val s = WaterState.parse(prefs(ctx).getString(KEY_STATE, null)) ?: return null
    val day = today()
    if (s.date != day) {
      s.date = day
      s.ml = pendingMl(ctx, day)
    }
    return s
  }

  fun save(ctx: Context, s: WaterState) {
    prefs(ctx).edit().putString(KEY_STATE, s.toJson()).commit()
  }

  fun clear(ctx: Context) {
    prefs(ctx).edit().remove(KEY_STATE).remove(KEY_TIMES).commit()
  }

  private fun drinks(ctx: Context): JSONArray = try {
    JSONArray(prefs(ctx).getString(KEY_DRINKS, "[]"))
  } catch (e: Exception) {
    JSONArray()
  }

  fun pendingMl(ctx: Context, date: String): Int {
    val list = drinks(ctx)
    var total = 0
    for (i in 0 until list.length()) {
      val d = list.optJSONObject(i) ?: continue
      if (d.optString("date") == date) total += d.optInt("ml")
    }
    return total
  }

  /** Hand the waiting glasses to the app (and forget them here). */
  fun takeDrinks(ctx: Context): String {
    val s = drinks(ctx).toString()
    prefs(ctx).edit().remove(KEY_DRINKS).commit()
    return s
  }

  /** One drink (`ml`, or the usual glass): onto the bottle and into the queue for the app. */
  fun drink(ctx: Context, ml: Int? = null): WaterState? {
    val s = load(ctx)
    val glass = (ml ?: s?.glassMl ?: 250).coerceIn(1, 3000)
    val list = drinks(ctx)
    list.put(JSONObject().put("date", today()).put("ml", glass))
    prefs(ctx).edit().putString(KEY_DRINKS, list.toString()).commit()
    if (s != null) {
      s.ml += glass
      save(ctx, s)
    }
    return s
  }

  fun setTimes(ctx: Context, times: List<Long>) {
    prefs(ctx).edit().putString(KEY_TIMES, JSONArray(times).toString()).commit()
  }

  fun times(ctx: Context): List<Long> = try {
    val a = JSONArray(prefs(ctx).getString(KEY_TIMES, "[]"))
    (0 until a.length()).map { a.getLong(it) }
  } catch (e: Exception) {
    emptyList()
  }
}

/**
 * One alarm at a time, for the next reminder: when it goes off the bottle notification
 * pops up (heads-up) and the following one is set. Inexact (no exact-alarm permission).
 */
object WaterAlarms {
  private fun intent(ctx: Context): PendingIntent {
    val i = Intent(ctx, WaterReceiver::class.java).setAction(WaterNotifier.ACTION_REMIND).setPackage(ctx.packageName)
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or
      (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
    return PendingIntent.getBroadcast(ctx, 47110, i, flags)
  }

  fun scheduleNext(ctx: Context) {
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val pi = intent(ctx)
    val next = WaterStore.times(ctx).filter { it > System.currentTimeMillis() + 30_000 }.minOrNull()
    if (next == null) {
      am.cancel(pi)
      return
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi)
    } else {
      am.set(AlarmManager.RTC_WAKEUP, next, pi)
    }
  }

  fun cancel(ctx: Context) {
    (ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(intent(ctx))
  }
}
