import Foundation
import UIKit

/// The picture on iPhone water reminders: a dark card in the app's colours with an upright
/// bottle filled to today's level on the left (that square is the banner's thumbnail), and
/// the litres on the right (seen when the reminder is expanded). Drawn like the Android
/// reminder's bottle (WaterNotifier.kt).
enum WaterBottleImage {
  private static let ink = UIColor(red: 0.067, green: 0.067, blue: 0.067, alpha: 1) // #111111
  private static let lime = UIColor(red: 0.831, green: 0.949, blue: 0.353, alpha: 1) // #D4F25A
  private static let waterTop = UIColor(red: 0.369, green: 0.714, blue: 1.0, alpha: 1) // #5EB6FF
  private static let waterBottom = UIColor(red: 0.145, green: 0.388, blue: 0.922, alpha: 1) // #2563EB
  private static let muted = UIColor(red: 0.722, green: 0.722, blue: 0.698, alpha: 1) // #B8B8B2

  /// Writes a new PNG (iOS moves each attachment into its own store, so every reminder needs
  /// its own file) and returns its file:// URL, or nil.
  static func write(ml: Int, goalMl: Int, glassMl: Int) -> String? {
    let goal = max(goalMl, 1)
    let fraction = CGFloat(min(max(Double(ml) / Double(goal), 0), 1))
    let size = CGSize(width: 800, height: 400)
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    let image = UIGraphicsImageRenderer(size: size, format: format).image { ctx in
      let cg = ctx.cgContext
      ink.setFill()
      cg.fill(CGRect(origin: .zero, size: size))
      drawBottle(in: CGRect(x: 0, y: 0, width: 400, height: 400), fraction: fraction, cg: cg)
      drawText(ml: ml, goalMl: goal, glassMl: glassMl, in: CGRect(x: 390, y: 0, width: 380, height: 400))
    }
    guard let data = image.pngData() else { return nil }
    let url = FileManager.default.temporaryDirectory
      .appendingPathComponent("fitsera-water-\(UUID().uuidString).png")
    do {
      try data.write(to: url)
      return url.absoluteString
    } catch {
      return nil
    }
  }

  private static func drawBottle(in square: CGRect, fraction: CGFloat, cg: CGContext) {
    // Upright bottle: body, shoulders into a neck, lime cap on top.
    let bodyW: CGFloat = 170
    let body = CGRect(x: square.midX - bodyW / 2, y: square.minY + 112, width: bodyW, height: 250)
    let neck = CGRect(x: square.midX - 34, y: square.minY + 70, width: 68, height: 52)
    let cap = CGRect(x: square.midX - 44, y: square.minY + 34, width: 88, height: 42)

    let bodyPath = UIBezierPath(roundedRect: body, cornerRadius: 46)
    let shape = UIBezierPath()
    shape.append(bodyPath)
    shape.append(UIBezierPath(roundedRect: neck, cornerRadius: 14))

    // Glass.
    UIColor.white.withAlphaComponent(0.12).setFill()
    shape.fill()

    // Water rising from the bottom with a wavy surface.
    if fraction > 0 {
      cg.saveGState()
      bodyPath.addClip()
      let amp: CGFloat = 9
      let level = fraction >= 1 ? body.minY - amp * 2 : body.maxY - body.height * fraction
      let water = UIBezierPath()
      water.move(to: CGPoint(x: body.minX, y: body.maxY))
      let steps = 24
      for i in 0...steps {
        let x = body.minX + body.width * CGFloat(i) / CGFloat(steps)
        let y = level + amp * sin(CGFloat(i) / CGFloat(steps) * .pi * 3)
        water.addLine(to: CGPoint(x: x, y: y))
      }
      water.addLine(to: CGPoint(x: body.maxX, y: body.maxY))
      water.close()
      water.addClip()
      let colors = [waterTop.cgColor, waterBottom.cgColor] as CFArray
      if let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: [0, 1]) {
        cg.drawLinearGradient(gradient, start: CGPoint(x: 0, y: body.minY), end: CGPoint(x: 0, y: body.maxY), options: [])
      }
      cg.restoreGState()
      // Light catching the water.
      cg.saveGState()
      bodyPath.addClip()
      UIColor.white.withAlphaComponent(0.25).setFill()
      let shineTop = max(level + amp * 2, body.minY + 30)
      if body.maxY - 36 > shineTop {
        UIBezierPath(roundedRect: CGRect(x: body.minX + 24, y: shineTop, width: 16, height: body.maxY - 36 - shineTop), cornerRadius: 8).fill()
      }
      cg.restoreGState()
    }

    // Measuring marks.
    UIColor.white.withAlphaComponent(0.35).setFill()
    for i in 1...3 {
      let y = body.maxY - body.height * CGFloat(i) / 4
      UIBezierPath(roundedRect: CGRect(x: body.maxX - 52, y: y - 3, width: 30, height: 6), cornerRadius: 3).fill()
    }

    // Outline.
    UIColor.white.withAlphaComponent(0.6).setStroke()
    bodyPath.lineWidth = 8
    bodyPath.stroke()
    let neckLine = UIBezierPath(roundedRect: neck, cornerRadius: 14)
    neckLine.lineWidth = 8
    neckLine.stroke()

    lime.setFill()
    UIBezierPath(roundedRect: cap, cornerRadius: 12).fill()
  }

  private static func litres(_ ml: Int) -> String {
    var s = String(format: "%.2f", Double(ml) / 1000)
    while s.hasSuffix("0") { s.removeLast() }
    if s.hasSuffix(".") { s.removeLast() }
    return s
  }

  private static func drawText(ml: Int, goalMl: Int, glassMl: Int, in rect: CGRect) {
    let left = Int(ceil(Double(max(goalMl - ml, 0)) / Double(max(glassMl, 1))))
    let lines: [(String, UIFont, UIColor)] = [
      ("\(litres(ml)) L", .systemFont(ofSize: 78, weight: .heavy), .white),
      ("of \(litres(goalMl)) L today", .systemFont(ofSize: 32, weight: .semibold), muted),
      (ml >= goalMl ? "Goal reached 🎉" : "\(left) \(left == 1 ? "glass" : "glasses") to go", .systemFont(ofSize: 32, weight: .bold), lime),
    ]
    let heights = lines.map { ceil(($0.0 as NSString).size(withAttributes: [.font: $0.1]).height) }
    let gap: CGFloat = 10
    var y = rect.midY - (heights.reduce(0, +) + gap * CGFloat(lines.count - 1)) / 2
    for (i, line) in lines.enumerated() {
      (line.0 as NSString).draw(
        in: CGRect(x: rect.minX, y: y, width: rect.width, height: heights[i]),
        withAttributes: [.font: line.1, .foregroundColor: line.2]
      )
      y += heights[i] + gap
    }
  }
}
