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
    WaterLiveActivityWidget()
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

/// Pause / Resume and Finish.
struct CardioControls: View {
  let state: CardioActivityAttributes.ContentState
  var body: some View {
    HStack(spacing: 8) {
      if state.paused {
        Button(intent: CardioResumeIntent()) { CardioButtonLabel(title: "Resume", symbol: "play.fill", filled: true) }
          .buttonStyle(.plain)
      } else {
        Button(intent: CardioPauseIntent()) { CardioButtonLabel(title: "Pause", symbol: "pause.fill", filled: true) }
          .buttonStyle(.plain)
      }
      Button(intent: CardioFinishIntent()) { CardioButtonLabel(title: "Finish", symbol: "flag.checkered", filled: false) }
        .buttonStyle(.plain)
    }
  }
}

struct CardioButtonLabel: View {
  let title: String
  let symbol: String
  let filled: Bool
  var body: some View {
    Label(title, systemImage: symbol)
      .font(.system(size: 14, weight: .semibold))
      .foregroundColor(filled ? ink : .white)
      .frame(maxWidth: .infinity, minHeight: 34)
      .background(
        RoundedRectangle(cornerRadius: 17)
          .fill(filled ? lime : Color.white.opacity(0.14))
      )
  }
}

/// The water reminder inside the walk: total so far and two Drink amounts.
struct CardioWaterRow: View {
  let state: CardioActivityAttributes.ContentState
  var body: some View {
    HStack(spacing: 6) {
      Image(systemName: "drop.fill").foregroundColor(cardioWater)
      VStack(alignment: .leading, spacing: 0) {
        Text("Time to drink water").font(.system(size: 12, weight: .semibold)).foregroundColor(.white)
        Text(state.waterText).font(.system(size: 11)).foregroundColor(muted).lineLimit(1)
      }
      Spacer(minLength: 4)
      ForEach([state.glassMl, state.altMl], id: \.self) { ml in
        Button(intent: CardioWaterIntent(ml: ml)) {
          Text("+\(ml) ml")
            .font(.system(size: 12, weight: .bold))
            .foregroundColor(.white)
            .padding(.horizontal, 10)
            .frame(minHeight: 30)
            .background(RoundedRectangle(cornerRadius: 15).fill(cardioWater))
        }
        .buttonStyle(.plain)
      }
    }
    .padding(.horizontal, 10)
    .padding(.vertical, 6)
    .background(RoundedRectangle(cornerRadius: 12).fill(Color(red: 0.118, green: 0.227, blue: 0.373)))
  }
}

private let cardioWater = Color(red: 0.231, green: 0.643, blue: 1.0) // #3BA4FF

struct CardioLockScreenView: View {
  let state: CardioActivityAttributes.ContentState
  var body: some View {
    // Lock screen Live Activities are at most 160 pt tall: with a water reminder, the
    // numbers move into one line so the Drink buttons fit.
    VStack(alignment: .leading, spacing: 8) {
      HStack {
        Image(systemName: cardioSymbol(state.kind)).foregroundColor(lime)
        Text(state.paused ? "\(state.kind) paused" : "\(state.kind) in progress")
          .font(.headline).foregroundColor(.white)
          .lineLimit(1)
        Spacer()
        CardioClock(state: state)
          .font(.title3.monospacedDigit().weight(.semibold)).foregroundColor(lime)
          .multilineTextAlignment(.trailing)
          .frame(maxWidth: 110, alignment: .trailing)
      }
      if state.waterDue {
        Text(state.steps > 0 ? "\(state.steps) steps · \(state.km) km · \(state.kcal) kcal" : "\(state.km) km · \(state.kcal) kcal")
          .font(.system(size: 13, weight: .medium).monospacedDigit()).foregroundColor(muted)
        CardioWaterRow(state: state)
      } else {
        HStack(spacing: 8) {
          CardioStat(value: "\(state.steps)", label: "steps")
          CardioStat(value: state.km, label: "km")
          CardioStat(value: "\(state.kcal)", label: "kcal")
        }
      }
      CardioControls(state: state)
    }
    .padding(14)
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
          VStack(spacing: 8) {
            if s.waterDue {
              CardioWaterRow(state: s)
            } else {
              HStack(spacing: 8) {
                CardioStat(value: "\(s.steps)", label: "steps")
                CardioStat(value: s.km, label: "km")
                CardioStat(value: "\(s.kcal)", label: "kcal")
              }
            }
            CardioControls(state: s)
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

// MARK: - Water bottle

private let water = Color(red: 0.231, green: 0.643, blue: 1.0) // #3BA4FF
private let waterDeep = Color(red: 0.145, green: 0.388, blue: 0.922) // #2563EB

/// 1250 → "1.25", 3000 → "3", 2500 → "2.5"
private func litres(_ ml: Int) -> String {
  var s = String(format: "%.2f", Double(ml) / 1000)
  while s.hasSuffix("0") { s.removeLast() }
  if s.hasSuffix(".") { s.removeLast() }
  return s
}

/// A bottle lying on its side: glass body, cap on the right, water filling from the left.
struct WaterBottle: View {
  let fraction: Double
  var height: CGFloat = 34

  var body: some View {
    let f = min(max(fraction, 0), 1)
    HStack(spacing: 0) {
      GeometryReader { geo in
        let r = height / 2.6
        ZStack(alignment: .leading) {
          RoundedRectangle(cornerRadius: r).fill(Color.white.opacity(0.10))
          RoundedRectangle(cornerRadius: r)
            .fill(LinearGradient(colors: [water, waterDeep], startPoint: .top, endPoint: .bottom))
            .frame(width: max(f > 0 ? r * 2 : 0, geo.size.width * f))
          // Measuring marks, like a real bottle.
          HStack(spacing: 0) {
            ForEach(1..<4) { _ in
              Spacer()
              Rectangle().fill(Color.white.opacity(0.28)).frame(width: 1.5, height: height * 0.36)
            }
            Spacer()
          }
          RoundedRectangle(cornerRadius: r).stroke(Color.white.opacity(0.55), lineWidth: 2)
        }
      }
      .frame(height: height)
      // Neck and cap.
      RoundedRectangle(cornerRadius: 3).fill(Color.white.opacity(0.55)).frame(width: 7, height: height * 0.5)
      RoundedRectangle(cornerRadius: 3).fill(lime).frame(width: 9, height: height * 0.62)
    }
    .accessibilityLabel("Water bottle \(Int(f * 100)) percent full")
  }
}

struct WaterDrinkButton: View {
  let glassMl: Int
  var body: some View {
    if #available(iOS 17.0, *) {
      Button(intent: WaterDrinkIntent()) {
        HStack(spacing: 5) {
          Image(systemName: "drop.fill").font(.system(size: 13, weight: .bold))
          Text("Drink \(glassMl) ml").font(.system(size: 14, weight: .bold))
        }
        .foregroundColor(ink)
        .padding(.horizontal, 14)
        .frame(height: 40)
        .background(Capsule().fill(lime))
      }
      .buttonStyle(.plain)
    } else {
      Text("Open Fitsera to log").font(.caption).foregroundColor(muted)
    }
  }
}

struct WaterLockScreenView: View {
  let state: WaterActivityAttributes.ContentState
  var body: some View {
    let fraction = Double(state.ml) / Double(max(state.goalMl, 1))
    let done = state.ml >= state.goalMl
    VStack(alignment: .leading, spacing: 12) {
      HStack(alignment: .center) {
        Image(systemName: "drop.fill").foregroundColor(water)
        VStack(alignment: .leading, spacing: 1) {
          Text(done ? "Water goal reached" : "Time to hydrate").font(.headline).foregroundColor(.white)
          Text("\(litres(state.ml)) of \(litres(state.goalMl)) L today")
            .font(.caption.monospacedDigit()).foregroundColor(muted)
        }
        Spacer(minLength: 8)
        WaterDrinkButton(glassMl: state.glassMl)
      }
      WaterBottle(fraction: fraction)
    }
    .padding(16)
  }
}

struct WaterLiveActivityWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: WaterActivityAttributes.self) { context in
      WaterLockScreenView(state: context.state)
        .activityBackgroundTint(ink)
        .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { context in
      let s = context.state
      let fraction = Double(s.ml) / Double(max(s.goalMl, 1))
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Label("Water", systemImage: "drop.fill")
            .font(.headline).foregroundColor(.white).padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          Text("\(litres(s.ml)) / \(litres(s.goalMl)) L")
            .font(.subheadline.monospacedDigit()).foregroundColor(lime).padding(.trailing, 4)
        }
        DynamicIslandExpandedRegion(.bottom) {
          HStack(spacing: 10) {
            WaterBottle(fraction: fraction, height: 28)
            WaterDrinkButton(glassMl: s.glassMl)
          }
          .padding(.horizontal, 4)
        }
      } compactLeading: {
        Image(systemName: "drop.fill").foregroundColor(water)
      } compactTrailing: {
        Text("\(litres(s.ml))L").font(.caption.monospacedDigit()).foregroundColor(.white)
      } minimal: {
        Image(systemName: "drop.fill").foregroundColor(water)
      }
    }
  }
}
