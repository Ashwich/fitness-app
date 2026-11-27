package com.fitsera.workoutlive

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Notification buttons: edit the saved workout, redraw, and tell the app if it's open. */
class WorkoutLiveReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val w = WorkoutLiveStore.load(context)
    if (w == null) {
      WorkoutLiveNotifier.cancel(context)
      return
    }
    when (intent.action) {
      WorkoutLiveNotifier.ACTION_WEIGHT_MINUS -> w.adjustWeight(-1)
      WorkoutLiveNotifier.ACTION_WEIGHT_PLUS -> w.adjustWeight(1)
      WorkoutLiveNotifier.ACTION_REPS_MINUS -> w.adjustReps(-1)
      WorkoutLiveNotifier.ACTION_REPS_PLUS -> w.adjustReps(1)
      WorkoutLiveNotifier.ACTION_DONE -> w.completeSet()
      WorkoutLiveNotifier.ACTION_NEXT -> w.nextExercise()
      else -> return
    }
    WorkoutLiveStore.save(context, w)
    WorkoutLiveNotifier.show(context, w)
    WorkoutLiveActivityModule.emitChange()
  }
}
