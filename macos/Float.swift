import AppKit

struct Frames: Decodable {
  let width: Int
  let height: Int
  let turn: Data
  let purr: Data
  let nom: Data

  func images(_ data: Data) -> [CGImage] {
    let size = width * height * 4
    return stride(from: 0, to: data.count, by: size).compactMap { start in
      guard let provider = CGDataProvider(data: data.subdata(in: start..<start + size) as CFData) else { return nil }
      return CGImage(
        width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: width * 4,
        space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
        provider: provider, decode: nil, shouldInterpolate: true, intent: .defaultIntent)
    }
  }
}

struct Message: Decodable {
  let name: String
  let mood: String
  let purr: String
  let color: [Double]
  let position: String
  let height: Double
  let terminals: [String]
  let isFed: Bool
  let frames: Frames?
}

final class PetView: NSView {
  let picture = CALayer()
  let label = CATextLayer()
  var onStroke = {}
  var onHover: (Bool) -> Void = { _ in }

  override init(frame: NSRect) {
    super.init(frame: frame)
    wantsLayer = true
    picture.contentsGravity = .resizeAspect
    label.alignmentMode = .center
    label.fontSize = 12
    label.font = NSFont.monospacedSystemFont(ofSize: 12, weight: .semibold)
    label.contentsScale = 2
    label.shadowOpacity = 0.8
    label.shadowRadius = 2
    label.shadowOffset = .zero
    layer?.addSublayer(picture)
    layer?.addSublayer(label)
    addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect], owner: self))
  }

  required init?(coder: NSCoder) { nil }

  override func layout() {
    super.layout()
    label.frame = CGRect(x: 0, y: 0, width: bounds.width, height: Pet.labelHeight)
    picture.frame = CGRect(x: 0, y: Pet.labelHeight, width: bounds.width, height: bounds.height - Pet.labelHeight)
  }

  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
  override func mouseDown(with event: NSEvent) { onStroke() }
  override func mouseEntered(with event: NSEvent) { onHover(true) }
  override func mouseExited(with event: NSEvent) { onHover(false) }
}

struct TerminalWindow {
  let id: CGWindowID
  let bounds: CGRect
  let blockers: [CGRect]
}

final class Pet {
  static let labelHeight: CGFloat = 18
  static let aspect: CGFloat = 1.1
  static let edge: CGFloat = 18
  static let promptHeight: CGFloat = 96
  static let tabBarHeight: CGFloat = 48

  var message: Message?
  var turn: [CGImage] = []
  var purr: [CGImage] = []
  var nom: [CGImage] = []
  var panels: [CGWindowID: NSPanel] = [:]
  var tick = 0
  var reaction: (images: [CGImage], text: String, until: Int)?
  var isHovered = false
  var lastBounds: [CGWindowID: CGRect] = [:]
  var bundleIds: [pid_t: String] = [:]

  func receive(_ next: Message) {
    if let frames = next.frames {
      turn = frames.images(frames.turn)
      purr = frames.images(frames.purr)
      nom = frames.images(frames.nom)
    }
    message = next
    if next.isFed { reaction = (nom, "Nom!", tick + 30) }
    draw()
  }

  func bundleId(_ pid: pid_t) -> String {
    if let known = bundleIds[pid] { return known }
    let id = NSRunningApplication(processIdentifier: pid)?.bundleIdentifier ?? ""
    bundleIds[pid] = id
    return id
  }

  func findWindows(_ terminals: [String]) -> [TerminalWindow] {
    let options: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
    let list = CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]] ?? []
    var inFront: [CGRect] = []
    var found: [TerminalWindow] = []
    for info in list {
      guard info[kCGWindowLayer as String] as? Int == 0,
        info[kCGWindowAlpha as String] as? Double ?? 0 > 0,
        let pid = info[kCGWindowOwnerPID as String] as? pid_t,
        let id = info[kCGWindowNumber as String] as? CGWindowID,
        let raw = info[kCGWindowBounds as String] as? NSDictionary,
        let bounds = CGRect(dictionaryRepresentation: raw)
      else { continue }
      if terminals.contains(bundleId(pid)), bounds.width >= 320, bounds.height >= 240 {
        found.append(TerminalWindow(id: id, bounds: bounds, blockers: inFront))
      }
      inFront.append(bounds)
    }
    return found
  }

  func place(in window: CGRect, _ message: Message) -> CGRect? {
    let size = CGSize(width: message.height * Self.aspect, height: message.height + Self.labelHeight)
    guard message.position != "off", window.width > size.width * 1.5, window.height > size.height + Self.promptHeight else { return nil }
    let isLeft = message.position.hasSuffix("left")
    let isTop = message.position.hasPrefix("top")
    return CGRect(
      x: isLeft ? window.minX + Self.edge : window.maxX - Self.edge - size.width,
      y: isTop ? window.minY + Self.tabBarHeight : window.maxY - Self.promptHeight - size.height,
      width: size.width, height: size.height)
  }

  func makePanel() -> NSPanel {
    let panel = NSPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
    panel.isOpaque = false
    panel.backgroundColor = .clear
    panel.hasShadow = false
    panel.level = .floating
    panel.hidesOnDeactivate = false
    panel.isReleasedWhenClosed = false
    panel.animationBehavior = .none
    panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle, .stationary]
    let view = PetView(frame: .zero)
    view.onStroke = { [unowned self] in
      reaction = (purr, message?.purr ?? "", tick + 25)
      draw()
    }
    view.onHover = { [unowned self] in
      isHovered = $0
      draw()
    }
    panel.contentView = view
    return panel
  }

  func follow() -> TimeInterval {
    guard let message, !turn.isEmpty else { return 0.25 }
    let windows = message.position == "off" ? [] : findWindows(message.terminals)
    let screenHeight = NSScreen.screens.first?.frame.height ?? 0
    for (id, panel) in panels where !windows.contains(where: { $0.id == id }) {
      panel.close()
      panels[id] = nil
    }
    for window in windows {
      guard let spot = place(in: window.bounds, message), !window.blockers.contains(where: { $0.intersects(spot) }) else {
        panels[window.id]?.orderOut(nil)
        continue
      }
      let panel = panels[window.id] ?? makePanel()
      panels[window.id] = panel
      let frame = CGRect(x: spot.minX, y: screenHeight - spot.maxY, width: spot.width, height: spot.height)
      if panel.frame != frame { panel.setFrame(frame, display: true) }
      if !panel.isVisible {
        panel.orderFrontRegardless()
        draw()
      }
    }
    let bounds = Dictionary(uniqueKeysWithValues: windows.map { ($0.id, $0.bounds) })
    defer { lastBounds = bounds }
    return bounds == lastBounds ? 0.2 : 1.0 / 60
  }

  func animate() {
    let isStill = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion && reaction == nil
    guard !isStill, panels.values.contains(where: \.isVisible) else { return }
    tick += 1
    if let current = reaction, tick > current.until { reaction = nil }
    draw()
  }

  func draw() {
    guard let message, !turn.isEmpty else { return }
    let images = reaction?.images ?? turn
    let image = images[tick % images.count]
    let text = reaction?.text ?? (isHovered ? message.mood : message.name)
    let color = CGColor(red: message.color[0] / 255, green: message.color[1] / 255, blue: message.color[2] / 255, alpha: 1)
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    for panel in panels.values where panel.isVisible {
      guard let view = panel.contentView as? PetView else { continue }
      view.picture.contents = image
      view.label.string = text
      view.label.foregroundColor = color
    }
    CATransaction.commit()
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let pet = Pet()

func follow() {
  let wait = pet.follow()
  DispatchQueue.main.asyncAfter(deadline: .now() + wait, execute: follow)
}

Thread.detachNewThread {
  while let line = readLine() {
    do {
      let decoder = JSONDecoder()
      let message = try decoder.decode(Message.self, from: Data(line.utf8))
      DispatchQueue.main.async { pet.receive(message) }
    } catch {
      FileHandle.standardError.write(Data("gitchi-float: \(error)\n".utf8))
    }
  }
  exit(0)
}

Timer.scheduledTimer(withTimeInterval: 0.125, repeats: true) { _ in pet.animate() }
follow()
app.run()
