import AppKit

struct Clips: Decodable {
  let width: Int
  let height: Int
  let frames: [String: Data]
  let blinks: [String: Data]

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

struct MenuEntry: Decodable {
  let title: String
  let command: String?
  let isOn: Bool?
  let items: [MenuEntry]?
}

struct Look: Decodable {
  let name: String
  let mood: String
  let color: [Double]
  var position: String
  let height: Double
  let terminals: [String]
  let menu: [MenuEntry]

  var isLeft: Bool { position.hasSuffix("left") }
  var isTop: Bool { position.hasPrefix("top") }
}

struct Act: Decodable {
  let clip: String
  let seconds: Double
  let fps: Double
  let hop: Double
  let travel: Double
  let text: String?
  let isAsked: Bool
}

struct Message: Decodable {
  let clips: Clips?
  let look: Look?
  let act: Act?
  let sound: Data?
}

func tell(_ line: String) {
  FileHandle.standardOutput.write(Data("\(line)\n".utf8))
}

var reducesMotion: Bool { NSWorkspace.shared.accessibilityDisplayShouldReduceMotion }

final class PetView: NSView {
  let picture = CALayer()
  let label = CATextLayer()
  var onGrab = {}
  var onRelease: (Bool) -> Void = { _ in }
  var onHover: (Bool) -> Void = { _ in }
  var entries: () -> [MenuEntry] = { [] }
  var grip: NSPoint?
  var hasMoved = false

  override init(frame: NSRect) {
    super.init(frame: frame)
    wantsLayer = true
    picture.contentsGravity = .resizeAspect
    picture.anchorPoint = CGPoint(x: 0.5, y: 0)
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
    if !reducesMotion {
      let breath = CABasicAnimation(keyPath: "transform.scale.y")
      breath.fromValue = 0.985
      breath.toValue = 1
      breath.duration = 1.6
      breath.autoreverses = true
      breath.repeatCount = .infinity
      breath.isRemovedOnCompletion = false
      breath.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
      breath.preferredFrameRateRange = CAFrameRateRange(minimum: 8, maximum: 15, preferred: 12)
      picture.add(breath, forKey: "breath")
    }
  }

  required init?(coder: NSCoder) { nil }

  override func layout() {
    super.layout()
    label.frame = CGRect(x: 0, y: 0, width: bounds.width, height: Pet.labelHeight)
    picture.frame = CGRect(x: 0, y: Pet.labelHeight, width: bounds.width, height: bounds.height - Pet.labelHeight)
  }

  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
  override func mouseEntered(with event: NSEvent) { onHover(true) }
  override func mouseExited(with event: NSEvent) { onHover(false) }

  override func mouseDown(with event: NSEvent) {
    grip = event.locationInWindow
    hasMoved = false
    onGrab()
  }

  override func mouseDragged(with event: NSEvent) {
    guard let grip, let window else { return }
    let mouse = NSEvent.mouseLocation
    let origin = NSPoint(x: mouse.x - grip.x, y: mouse.y - grip.y)
    if !hasMoved, hypot(origin.x - window.frame.minX, origin.y - window.frame.minY) < 5 { return }
    hasMoved = true
    window.setFrameOrigin(origin)
  }

  override func mouseUp(with event: NSEvent) {
    onRelease(hasMoved)
    if !hasMoved { tell("stroke") }
    grip = nil
    hasMoved = false
  }

  override func menu(for event: NSEvent) -> NSMenu? { build(entries()) }

  func build(_ entries: [MenuEntry]) -> NSMenu {
    let menu = NSMenu()
    for entry in entries {
      let item = NSMenuItem(title: entry.title, action: entry.items == nil ? #selector(choose) : nil, keyEquivalent: "")
      item.target = self
      item.representedObject = entry.command
      item.state = entry.isOn == true ? .on : .off
      if let items = entry.items { item.submenu = build(items) }
      menu.addItem(item)
    }
    return menu
  }

  @objc func choose(_ item: NSMenuItem) {
    if let command = item.representedObject as? String { tell(command) }
  }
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

  static let gazes = 9

  var look: Look?
  var clips: [String: [CGImage]] = [:]
  var blinks: [String: [CGImage]] = [:]
  var act: (motion: Act, start: Date)?
  var pausedWalk: (motion: Act, elapsed: Double)?
  var lift = 0.0
  var panels: [CGWindowID: NSPanel] = [:]
  var bounds: [CGWindowID: CGRect] = [:]
  var held: CGWindowID?
  var isHovered = false
  var bundleIds: [pid_t: String] = [:]
  var gaze = 4
  var glance = 4
  var nextGlance = Date()
  var lastMouse = NSPoint.zero
  var mouseMoved = Date.distantPast
  var nextBlink = Date()
  var sound: NSSound?

  func receive(_ message: Message) {
    if let next = message.clips {
      clips = next.frames.mapValues(next.images)
      blinks = next.blinks.mapValues(next.images)
    }
    if let next = message.look { look = next }
    if let next = message.act { begin(next) }
    if let next = message.sound {
      sound = NSSound(data: next)
      if sound?.play() != true { FileHandle.standardError.write(Data("gitchi-float: could not play the sound\n".utf8)) }
    }
    draw()
  }

  func begin(_ next: Act) {
    pauseWalk()
    if next.clip == "idle", next.isAsked, let walk = pausedWalk {
      pausedWalk?.elapsed = max(walk.elapsed, walk.motion.seconds - walk.elapsed)
    }
    let isWalkingAlready = next.travel > 0 && pausedWalk != nil
    act = next.clip == "idle" || isWalkingAlready || (reducesMotion && !next.isAsked) ? nil : (next, Date())
    resumeWalk()
  }

  func pauseWalk() {
    guard let current = act, current.motion.travel > 0 else { return }
    pausedWalk = (current.motion, -current.start.timeIntervalSinceNow)
    act = nil
  }

  func resumeWalk() {
    guard act == nil, held == nil, let walk = pausedWalk else { return }
    act = (walk.motion, Date(timeIntervalSinceNow: -walk.elapsed))
    pausedWalk = nil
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

  func step(_ look: Look, room: CGFloat) -> CGVector {
    let elapsed = act.map { -$0.start.timeIntervalSinceNow } ?? 0
    let walk = pausedWalk ?? act.map { ($0.motion, elapsed) }
    let progress = walk.map { min($0.elapsed / $0.motion.seconds, 1) } ?? 0
    let distance = min((walk?.motion.travel ?? 0) * look.height, room) * (1 - abs(2 * progress - 1))
    if let motion = act?.motion, motion.hop > 0, elapsed < motion.seconds {
      lift = motion.hop * look.height * abs(sin(elapsed * .pi / 0.6))
    } else {
      lift = lift < 1 ? 0 : lift * 0.75
    }
    return CGVector(dx: look.isLeft ? distance : -distance, dy: -lift)
  }

  func place(in window: CGRect, _ look: Look) -> CGRect? {
    let size = CGSize(width: look.height * Self.aspect, height: look.height + Self.labelHeight)
    guard window.width > size.width * 1.5, window.height > size.height + Self.promptHeight else { return nil }
    let step = step(look, room: window.width - size.width - Self.edge * 2)
    return CGRect(
      x: (look.isLeft ? window.minX + Self.edge : window.maxX - Self.edge - size.width) + step.dx,
      y: (look.isTop ? window.minY + Self.tabBarHeight : window.maxY - Self.promptHeight - size.height) + step.dy,
      width: size.width, height: size.height)
  }

  func makePanel(over id: CGWindowID) -> NSPanel {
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
    view.entries = { [unowned self] in look?.menu ?? [] }
    view.onGrab = { [unowned self] in
      held = id
      pauseWalk()
    }
    view.onRelease = { [unowned self] hasMoved in
      held = nil
      if hasMoved { drop(panel, in: id) }
    }
    view.onHover = { [unowned self] in
      isHovered = $0
      draw()
    }
    panel.contentView = view
    return panel
  }

  func drop(_ panel: NSPanel, in id: CGWindowID) {
    pausedWalk = nil
    lift = 0
    guard let window = bounds[id] else { return }
    let top = (NSScreen.screens.first?.frame.height ?? 0) - panel.frame.midY
    let corner = "\(top < window.midY ? "top" : "bottom")-\(panel.frame.midX < window.midX ? "left" : "right")"
    look?.position = corner
    tell("--position \(corner)")
  }

  func follow() -> TimeInterval {
    guard let look, !clips.isEmpty else { return 0.25 }
    let windows = look.position == "off" ? [] : findWindows(look.terminals)
    let screenHeight = NSScreen.screens.first?.frame.height ?? 0
    for (id, panel) in panels where !windows.contains(where: { $0.id == id }) {
      panel.close()
      panels[id] = nil
      if held == id { held = nil }
    }
    for window in windows where window.id != held {
      guard let spot = place(in: window.bounds, look), !window.blockers.contains(where: { $0.intersects(spot) }) else {
        panels[window.id]?.orderOut(nil)
        continue
      }
      let panel = panels[window.id] ?? makePanel(over: window.id)
      panels[window.id] = panel
      let frame = CGRect(x: spot.minX, y: screenHeight - spot.maxY, width: spot.width, height: spot.height)
      if panel.frame != frame { panel.setFrame(frame, display: true) }
      if !panel.isVisible {
        panel.orderFrontRegardless()
        draw()
      }
    }
    let next = Dictionary(uniqueKeysWithValues: windows.map { ($0.id, $0.bounds) })
    defer { bounds = next }
    if next != bounds { return 1.0 / 60 }
    return lift > 0 || act.map { $0.motion.hop > 0 || $0.motion.travel > 0 } == true ? 1.0 / 30 : 0.2
  }

  func animate() {
    guard panels.values.contains(where: \.isVisible) else { return }
    if let current = act, -current.start.timeIntervalSinceNow > current.motion.seconds { act = nil }
    resumeWalk()
    if !reducesMotion {
      blink()
      if act == nil { lookAround() }
    }
    draw()
  }

  func lookAround() {
    let now = Date()
    let mouse = NSEvent.mouseLocation
    if mouse != lastMouse {
      lastMouse = mouse
      mouseMoved = now
    }
    if now.timeIntervalSince(mouseMoved) > 8, now > nextGlance {
      glance = Int.random(in: 1..<Self.gazes - 1)
      nextGlance = now.addingTimeInterval(.random(in: 2...6))
    }
    if now.timeIntervalSince(mouseMoved) <= 8, let panel = panels.values.first(where: \.isVisible) {
      let turn = atan((mouse.x - panel.frame.midX) / 400) / (.pi / 2)
      glance = Int((CGFloat(Self.gazes - 1) * (turn + 1) / 2).rounded())
    }
    gaze += (glance - gaze).signum()
  }

  func blink() {
    let now = Date()
    guard now > nextBlink.addingTimeInterval(0.16) else { return }
    let isDouble = Int.random(in: 0..<5) == 0
    nextBlink = now.addingTimeInterval(isDouble ? 0.16 : .random(in: 1...6))
  }

  func currentImage(_ look: Look) -> CGImage? {
    let set = !reducesMotion && Date() > nextBlink ? blinks : clips
    guard let act, let images = set[act.motion.clip], !images.isEmpty else { return set["idle"]?[gaze] }
    let elapsed = -act.start.timeIntervalSinceNow
    let frame = Int(elapsed * act.motion.fps)
    guard act.motion.travel > 0 else { return images[frame % images.count] }
    let half = images.count / 2
    let isLeaving = elapsed < act.motion.seconds / 2
    return images[frame % half + (isLeaving == look.isLeft ? half : 0)]
  }

  func draw() {
    guard let look, let image = currentImage(look) else { return }
    let text = act?.motion.text ?? (isHovered ? look.mood : look.name)
    let color = CGColor(red: look.color[0] / 255, green: look.color[1] / 255, blue: look.color[2] / 255, alpha: 1)
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    for panel in panels.values where panel.isVisible {
      guard let view = panel.contentView as? PetView else { continue }
      if view.picture.contents as AnyObject? !== image { view.picture.contents = image }
      if view.label.string as? String != text { view.label.string = text }
      if view.label.foregroundColor != color { view.label.foregroundColor = color }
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

Timer.scheduledTimer(withTimeInterval: 0.08, repeats: true) { _ in pet.animate() }
follow()
app.run()
