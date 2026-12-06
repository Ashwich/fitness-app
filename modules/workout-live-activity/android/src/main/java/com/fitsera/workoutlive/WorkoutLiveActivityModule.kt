package com.fitsera.workoutlive

import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.lang.ref.WeakReference

/**
 * Android side of the workout "live activity": the same JS API as the iOS module
 * (isSupported, sync, getState, end), shown as a styled pinned notification.
 * Emits "onChange" when a set is logged from the notification while the app is running.
 */
class WorkoutLiveActivityModule : Module() {
  private val context: Context?
    get() = appContext.reactContext?.applicationContext

  override fun definition() = ModuleDefinition {
    Name("WorkoutLiveActivity")

    Events("onChange", "onWater", "onCardio")

    OnCreate {
      instance = WeakReference(this@WorkoutLiveActivityModule)
    }

    // A tap on the walk / run notification (or its Finish) while the app was already open.
    OnNewIntent { intent ->
      val what = intent.getStringExtra(CardioNotifier.EXTRA_OPEN)
      if (!what.isNullOrEmpty()) {
        intent.removeExtra(CardioNotifier.EXTRA_OPEN)
        context?.let { CardioStore.setAction(it, what) }
        emitCardio()
      }
    }

    Function("isSupported") {
      val ctx = context ?: return@Function false
      WorkoutLiveNotifier.canPost(ctx)
    }

    Function("getState") {
      val ctx = context ?: return@Function null
      WorkoutLiveStore.loadJson(ctx)
    }

    /**
     * Save the workout and post (or refresh) the notification. Returns "dirty" without
     * saving when sets were logged from the notification that the app hasn't read yet.
     */
    AsyncFunction("sync") { json: String, force: Boolean ->
      val ctx = context ?: return@AsyncFunction "unsupported"
      if (!force && WorkoutLiveStore.load(ctx)?.dirty == true) return@AsyncFunction "dirty"
      val w = LiveWorkout.parse(json) ?: return@AsyncFunction "invalid"
      WorkoutLiveStore.save(ctx, w)
      if (!WorkoutLiveNotifier.canPost(ctx)) return@AsyncFunction "disabled"
      WorkoutLiveNotifier.show(ctx, w)
      "ok"
    }

    AsyncFunction("end") {
      context?.let { ctx ->
        WorkoutLiveStore.clear(ctx)
        WorkoutLiveNotifier.cancel(ctx)
      }
      Unit
    }

    // Water: save today's water, the drink sizes and the reminder times. Nothing is shown
    // here (the card only pops up when a reminder is due); a card already on screen is
    // redrawn with the new numbers. Drinks logged from it that the app hasn't read yet are
    // added on top, so it never goes back.
    AsyncFunction("waterSync") { json: String ->
      val ctx = context ?: return@AsyncFunction "unsupported"
      val o = JSONObject(json)
      val s = WaterState.from(o)
      s.ml += WaterStore.pendingMl(ctx, s.date)
      WaterStore.save(ctx, s)
      val times = o.optJSONArray("remindAt")
      WaterStore.setTimes(ctx, (0 until (times?.length() ?: 0)).map { times!!.getLong(it) })
      WaterAlarms.scheduleNext(ctx)
      if (!WorkoutLiveNotifier.canPost(ctx)) return@AsyncFunction "disabled"
      if (s.goalReached) {
        WaterNotifier.cancel(ctx)
        if (CardioStore.load(ctx)?.waterDue == true) CardioNotifier.waterDone(ctx)
      } else if (WaterNotifier.isShowing(ctx)) {
        WaterNotifier.show(ctx, alert = false)
      }
      "ok"
    }

    /** Glasses logged from the notification since the last call: [{ date, ml }]. */
    Function("waterTakeDrinks") {
      val ctx = context ?: return@Function "[]"
      WaterStore.takeDrinks(ctx)
    }

    AsyncFunction("waterEnd") {
      context?.let { ctx ->
        WaterStore.clear(ctx)
        WaterAlarms.cancel(ctx)
        WaterNotifier.cancel(ctx)
      }
      Unit
    }

    // Walk / run notification (same calls as the iPhone Live Activity).
    // json: { kind, timerStart, elapsedSec, steps, km, kcal, paused }
    AsyncFunction("cardioStart") { json: String ->
      val ctx = context ?: return@AsyncFunction "unsupported"
      CardioStore.takeAction(ctx)
      CardioStore.save(ctx, CardioState.parse(json) ?: return@AsyncFunction "invalid")
      if (!WorkoutLiveNotifier.canPost(ctx)) return@AsyncFunction "disabled"
      WaterNotifier.cancel(ctx)
      CardioNotifier.show(ctx)
      "ok"
    }

    AsyncFunction("cardioUpdate") { json: String ->
      val ctx = context ?: return@AsyncFunction "unsupported"
      CardioStore.update(ctx, json) ?: return@AsyncFunction "invalid"
      if (!WorkoutLiveNotifier.canPost(ctx)) return@AsyncFunction "disabled"
      CardioNotifier.show(ctx)
      "ok"
    }

    AsyncFunction("cardioEnd") {
      context?.let { ctx ->
        CardioStore.clear(ctx)
        CardioNotifier.cancel(ctx)
      }
      Unit
    }

    /**
     * A button pressed on the walk / run notification that the app hasn't handled yet:
     * "pause" | "resume" | "open" | "finish" | "". Also catches the app being started by a
     * tap on it.
     */
    Function("cardioTakeAction") {
      val ctx = context ?: return@Function ""
      val launch = appContext.currentActivity?.intent
      val opened = launch?.getStringExtra(CardioNotifier.EXTRA_OPEN)
      if (!opened.isNullOrEmpty()) {
        launch?.removeExtra(CardioNotifier.EXTRA_OPEN)
        CardioStore.setAction(ctx, opened)
      }
      CardioStore.takeAction(ctx)
    }

    // Share card → Pictures/Fitsera, without a photos permission (see GallerySaver).
    AsyncFunction("saveImageToGallery") { path: String ->
      val ctx = context ?: throw IllegalStateException("App not ready")
      GallerySaver.save(ctx, path)
    }
  }

  companion object {
    private var instance: WeakReference<WorkoutLiveActivityModule>? = null

    fun emitCardio() {
      try {
        instance?.get()?.sendEvent("onCardio", mapOf<String, Any?>())
      } catch (e: Exception) {
        // App not running: it reads the button press when it opens.
      }
    }

    fun emitWater() {
      try {
        instance?.get()?.sendEvent("onWater", mapOf<String, Any?>())
      } catch (e: Exception) {
        // App not running: it reads the glasses when it opens.
      }
    }

    fun emitChange() {
      try {
        instance?.get()?.sendEvent("onChange", mapOf<String, Any?>())
      } catch (e: Exception) {
        // App not running: it picks the sets up when it opens.
      }
    }
  }
}
