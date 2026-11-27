import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

private let lime = Color(red: 0.831, green: 0.949, blue: 0.353) // #D4F25A
private let ink = Color(red: 0.067, green: 0.067, blue: 0.067) // #111111
private let muted = Color.white.opacity(0.6)

@main
struct WorkoutLiveBundle: WidgetBundle {
  var body: some Widget {
    WorkoutLiveActivityWidget()
    CardioLiveActivityWidget()
  }
}

struct WorkoutLiveActivityWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: WorkoutActivityAttributes.self) { context in
      LockScreenView(state: context.state, startedAt: context.attributes.startedAt)
        .activityBackgroundTint(ink)
        .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { context in
      let s = context.state
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          VStack(alignment: .leading, spacing: 2) {
            Text(s.exercise).font(.headline).foregroundColor(.white).lineLimit(1)
            Text(s.finished ? "\(s.doneCount)/\(s.totalCount) exercises" : "Set \(s.setNumber) of \(s.setCount)")
              .font(.caption).foregroundColor(muted)
          }
          .padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          ElapsedText(startedAt: context.attributes.startedAt)
            .font(.caption.monospacedDigit()).foregroundColor(lime)
            .padding(.trailing, 4)
        }
        DynamicIslandExpandedRegion(.bottom) {
          if s.finished {
            Text("Open Fitsera to finish").font(.subheadline).foregroundColor(muted)
          } else {
            Controls(state: s)
          }
        }
      } compactLeading: {
        Image(systemName: "dumbbell.fill").foregroundColor(lime)
      } compactTrailing: {
        Text(s.finished ? "Done" : "\(s.weight)×\(s.reps)")
          .font(.caption.monospacedDigit()).foregroundColor(.white)
      } minimal: {
        Image(systemName: "dumbbell.fill").foregroundColor(lime)
      }
    }
  }
}

struct ElapsedText: View {
  let startedAt: Date
  var body: some View {
    Text(timerInterval: startedAt...Date.distantFuture, countsDown: false)
      .multilineTextAlignment(.trailing)
  }
}

struct LockScreenView: View {
  let state: WorkoutActivityAttributes.ContentState
  let startedAt: Date

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack(alignment: .firstTextBaseline) {
        VStack(alignment: .leading, spacing: 2) {
          Text(state.exercise).font(.headline).foregroundColor(.white).lineLimit(1)
          Text(
            state.finished
              ? "\(state.doneCount)/\(state.totalCount) exercises · open Fitsera to finish"
              : "Set \(state.setNumber) of \(state.setCount) · \(state.doneCount)/\(state.totalCount) exercises"
          )
          .font(.caption).foregroundColor(muted).lineLimit(1)
        }
        Spacer(minLength: 8)
        ElapsedText(startedAt: startedAt)
          .font(.subheadline.monospacedDigit()).foregroundColor(lime)
          .frame(maxWidth: 70, alignment: .trailing)
      }
      if !state.finished {
        Controls(state: state)
      }
    }
    .padding(16)
  }
}

/// − weight +   − reps +   ✓   →
struct Controls: View {
  let state: WorkoutActivityAttributes.ContentState

  var body: some View {
    if #available(iOS 17.0, *) {
      HStack(spacing: 8) {
        ValueStepper(
          value: state.weight,
          label: state.unit,
          minus: WorkoutAdjustWeightIntent(steps: -1),
          plus: WorkoutAdjustWeightIntent(steps: 1)
        )
        ValueStepper(
          value: state.reps,
          label: "reps",
          minus: WorkoutAdjustRepsIntent(delta: -1),
          plus: WorkoutAdjustRepsIntent(delta: 1)
        )
        Button(intent: WorkoutCompleteSetIntent()) {
          Image(systemName: "checkmark")
            .font(.system(size: 16, weight: .bold))
            .foregroundColor(ink)
            .frame(width: 44, height: 44)
            .background(Circle().fill(lime))
        }
        .buttonStyle(.plain)
        Button(intent: WorkoutNextExerciseIntent()) {
          Image(systemName: "forward.end.fill")
            .font(.system(size: 13, weight: .semibold))
            .foregroundColor(.white)
            .frame(width: 36, height: 44)
        }
        .buttonStyle(.plain)
      }
    } else {
      HStack {
        Text("\(state.weight) \(state.unit) × \(state.reps) reps").font(.subheadline).foregroundColor(.white)
        Spacer()
      }
    }
  }
}

@available(iOS 17.0, *)
struct ValueStepper<Minus: AppIntent, Plus: AppIntent>: View {
  let value: String
  let label: String
  let minus: Minus
  let plus: Plus

  var body: some View {
    HStack(spacing: 0) {
      Button(intent: minus) {
        Image(systemName: "minus").font(.system(size: 12, weight: .bold)).frame(width: 28, height: 44)
      }
      .buttonStyle(.plain)
      VStack(spacing: 0) {
        Text(value).font(.system(size: 17, weight: .semibold).monospacedDigit()).lineLimit(1).minimumScaleFactor(0.7)
        Text(label).font(.system(size: 10)).foregroundColor(muted)
      }
      .frame(maxWidth: .infinity)
      Button(intent: plus) {
        Image(systemName: "plus").font(.system(size: 12, weight: .bold)).frame(width: 28, height: 44)
      }
      .buttonStyle(.plain)
    }
    .foregroundColor(.white)
    .background(RoundedRectangle(cornerRadius: 12).fill(Color.white.opacity(0.12)))
  }
}

// MARK: - Walk / run

struct CardioClock: View {
  let state: CardioActivityAttributes.ContentState
  var body: some View {
    if state.paused {
      Text(CardioClock.format(state.elapsedSec))
    } else {
      Text(timerInterval: state.timerStart...Date.distantFuture, countsDown: false)
    }
  }

  static func format(_ sec: Int) -> String {
    let h = sec / 3600, m = (sec % 3600) / 60, s = sec % 60
    return h > 0 ? String(format: "%d:%02d:%02d", h, m, s) : String(format: "%d:%02d", m, s)
  }
}

private func cardioSymbol(_ kind: String) -> String {
  kind.lowercased().contains("run") ? "figure.run" : "figure.walk"
}

struct CardioStat: View {
  let value: String
  let label: String
  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(value).font(.system(size: 20, weight: .semibold).monospacedDigit()).foregroundColor(.white)
        .lineLimit(1).minimumScaleFactor(0.7)
      Text(label).font(.system(size: 11)).foregroundColor(muted)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

struct CardioLockScreenView: View {
  let state: CardioActivityAttributes.ContentState
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack {
        Image(systemName: cardioSymbol(state.kind)).foregroundColor(lime)
        Text(state.paused ? "\(state.kind) paused" : "\(state.kind) in progress")
          .font(.headline).foregroundColor(.white)
        Spacer()
        CardioClock(state: state)
          .font(.title3.monospacedDigit().weight(.semibold)).foregroundColor(lime)
          .multilineTextAlignment(.trailing)
          .frame(maxWidth: 110, alignment: .trailing)
      }
      HStack(spacing: 8) {
        CardioStat(value: "\(state.steps)", label: "steps")
        CardioStat(value: state.km, label: "km")
        CardioStat(value: "\(state.kcal)", label: "kcal")
      }
    }
    .padding(16)
  }
}

struct CardioLiveActivityWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: CardioActivityAttributes.self) { context in
      CardioLockScreenView(state: context.state)
        .activityBackgroundTint(ink)
        .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { context in
      let s = context.state
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Label(s.kind, systemImage: cardioSymbol(s.kind))
            .font(.headline).foregroundColor(.white).padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          CardioClock(state: s)
            .font(.headline.monospacedDigit()).foregroundColor(lime)
            .multilineTextAlignment(.trailing)
            .frame(maxWidth: 90, alignment: .trailing)
            .padding(.trailing, 4)
        }
        DynamicIslandExpandedRegion(.bottom) {
          HStack(spacing: 8) {
            CardioStat(value: "\(s.steps)", label: "steps")
            CardioStat(value: s.km, label: "km")
            CardioStat(value: "\(s.kcal)", label: "kcal")
          }
          .padding(.horizontal, 4)
        }
      } compactLeading: {
        Image(systemName: cardioSymbol(s.kind)).foregroundColor(lime)
      } compactTrailing: {
        CardioClock(state: s)
          .font(.caption.monospacedDigit()).foregroundColor(.white)
          .frame(maxWidth: 48)
      } minimal: {
        Image(systemName: cardioSymbol(s.kind)).foregroundColor(lime)
      }
    }
  }
}
