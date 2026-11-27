package com.fitsera.workoutlive

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

// Android twin of ios/WorkoutLiveModel.swift: the workout as the app writes it
// (src/services/workoutLiveService.js) and the edits the notification buttons make.

data class LiveSet(var weight: String, var reps: String, var done: Boolean)

/** What the notification shows. */
data class LiveView(
  val exercise: String,
  val setNumber: Int,
  val setCount: Int,
  val weight: String,
  val reps: String,
  val unit: String,
  val doneCount: Int,
  val totalCount: Int,
  val finished: Boolean,
)

class LiveWorkout(
  var startedAt: Double,
  var unit: String,
  val names: List<String>,
  val sets: MutableList<MutableList<LiveSet>>,
  val done: MutableList<Int>,
  var dirty: Boolean,
) {
  /** First unfinished exercise, and its first unticked set. */
  fun position(): Pair<Int, Int>? {
    val ex = names.indices.firstOrNull { !done.contains(it) } ?: return null
    val list = if (ex < sets.size) sets[ex] else mutableListOf()
    val s = list.indexOfFirst { !it.done }
    return ex to (if (s < 0) list.size else s)
  }

  /** Make sure the current set exists (copying the previous one's numbers). */
  private fun ensureCurrent(): Pair<Int, Int>? {
    val pos = position() ?: return null
    while (sets.size <= pos.first) sets.add(mutableListOf())
    val list = sets[pos.first]
    if (pos.second >= list.size) {
      val prev = list.lastOrNull()
      list.add(LiveSet(prev?.weight ?: "", prev?.reps ?: "", false))
    }
    return pos
  }

  fun adjustReps(delta: Int) {
    val (ex, s) = ensureCurrent() ?: return
    val cur = sets[ex][s]
    cur.reps = maxOf(0, number(cur.reps).toInt() + delta).toString()
    dirty = true
  }

  fun adjustWeight(steps: Int) {
    val (ex, s) = ensureCurrent() ?: return
    val step = if (unit == "lb") 5.0 else 2.5
    val cur = sets[ex][s]
    cur.weight = text(maxOf(0.0, number(cur.weight) + steps * step))
    dirty = true
  }

  fun completeSet() {
    val (ex, s) = ensureCurrent() ?: return
    sets[ex][s].done = true
    if (sets[ex].all { it.done } && !done.contains(ex)) done.add(ex)
    dirty = true
  }

  fun nextExercise() {
    val (ex, _) = position() ?: return
    if (ex < sets.size) {
      sets[ex].forEach { if (it.reps.isNotEmpty() || it.weight.isNotEmpty()) it.done = true }
    }
    if (!done.contains(ex)) done.add(ex)
    dirty = true
  }

  fun view(): LiveView {
    val pos = position()
      ?: return LiveView("All exercises done", 0, 0, "", "", unit, done.size, names.size, true)
    val list = if (pos.first < sets.size) sets[pos.first] else mutableListOf()
    val cur = if (pos.second < list.size) list[pos.second] else list.lastOrNull()
    return LiveView(
      exercise = names[pos.first],
      setNumber = pos.second + 1,
      setCount = maxOf(list.size, pos.second + 1),
      weight = cur?.weight?.ifEmpty { "0" } ?: "0",
      reps = cur?.reps?.ifEmpty { "0" } ?: "0",
      unit = unit,
      doneCount = done.size,
      totalCount = names.size,
      finished = false,
    )
  }

  fun toJson(): String {
    val o = JSONObject()
    o.put("startedAt", startedAt)
    o.put("unit", unit)
    o.put("names", JSONArray(names))
    val all = JSONArray()
    sets.forEach { list ->
      val arr = JSONArray()
      list.forEach { s ->
        arr.put(JSONObject().put("weight", s.weight).put("reps", s.reps).put("done", s.done))
      }
      all.put(arr)
    }
    o.put("sets", all)
    o.put("done", JSONArray(done))
    o.put("dirty", dirty)
    return o.toString()
  }

  companion object {
    private fun number(s: String): Double = s.replace(',', '.').toDoubleOrNull() ?: 0.0

    private fun text(v: Double): String =
      if (v == Math.rint(v)) v.toLong().toString() else String.format(java.util.Locale.US, "%.1f", v)

    fun parse(json: String?): LiveWorkout? {
      if (json.isNullOrEmpty()) return null
      return try {
        val o = JSONObject(json)
        val namesArr = o.optJSONArray("names") ?: JSONArray()
        val names = (0 until namesArr.length()).map { namesArr.optString(it) }
        val setsArr = o.optJSONArray("sets") ?: JSONArray()
        val sets = (0 until setsArr.length()).map { i ->
          val arr = setsArr.optJSONArray(i) ?: JSONArray()
          (0 until arr.length()).map { j ->
            val s = arr.optJSONObject(j) ?: JSONObject()
            LiveSet(s.optString("weight", ""), s.optString("reps", ""), s.optBoolean("done", false))
          }.toMutableList()
        }.toMutableList()
        val doneArr = o.optJSONArray("done") ?: JSONArray()
        val done = (0 until doneArr.length()).map { doneArr.optInt(it) }.toMutableList()
        LiveWorkout(
          o.optDouble("startedAt", System.currentTimeMillis().toDouble()),
          o.optString("unit", "kg"),
          names,
          sets,
          done,
          o.optBoolean("dirty", false),
        )
      } catch (e: Exception) {
        null
      }
    }
  }
}

/** The workout JSON, kept in the app's own preferences (read by the receiver and the module). */
object WorkoutLiveStore {
  private const val PREFS = "fitsera_workout_live"
  private const val KEY = "state"

  private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun loadJson(ctx: Context): String? = prefs(ctx).getString(KEY, null)

  fun load(ctx: Context): LiveWorkout? = LiveWorkout.parse(loadJson(ctx))

  fun save(ctx: Context, w: LiveWorkout) {
    prefs(ctx).edit().putString(KEY, w.toJson()).apply()
  }

  fun clear(ctx: Context) {
    prefs(ctx).edit().remove(KEY).apply()
  }
}
