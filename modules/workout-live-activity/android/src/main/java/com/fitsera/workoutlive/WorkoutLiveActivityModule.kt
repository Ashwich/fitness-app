package com.fitsera.workoutlive

import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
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

    Events("onChange")

    OnCreate {
      instance = WeakReference(this@WorkoutLiveActivityModule)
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

    // Share card → Pictures/Fitsera, without a photos permission (see GallerySaver).
    AsyncFunction("saveImageToGallery") { path: String ->
      val ctx = context ?: throw IllegalStateException("App not ready")
      GallerySaver.save(ctx, path)
    }
  }

  companion object {
    private var instance: WeakReference<WorkoutLiveActivityModule>? = null

    fun emitChange() {
      try {
        instance?.get()?.sendEvent("onChange", mapOf<String, Any?>())
      } catch (e: Exception) {
        // App not running: it picks the sets up when it opens.
      }
    }
  }
}
