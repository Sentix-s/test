import Flutter
import GameController
import UIKit

/// Streams raw mouse input from a Bluetooth/USB mouse (GameController GCMouse, iOS 14+)
/// to Dart on the "remotedesk/hardware_mouse" event channel:
///   {t: "state", connected: Int}            mouse connected / disconnected
///   {t: "move", dx: Double, dy: Double}      relative motion (screen axes, y down), coalesced per frame
///   {t: "button", b: Int, down: Bool}        0 left, 1 right, 2 middle, 3/4 side buttons
///   {t: "scroll", dx: Double, dy: Double}    wheel (positive dy = away from the user / scroll up)
///
/// iOS decides whether an app receives GCMouse input: on iPad it does whenever the app is
/// in front; on iPhone a mouse is normally driven by AssistiveTouch (the pointer then acts
/// like a finger and the regular touch handling applies). Nothing here bypasses that.
final class HardwareMouseBridge: NSObject, FlutterStreamHandler {
  private static var instance: HardwareMouseBridge?

  private var sink: FlutterEventSink?
  private var observers: [NSObjectProtocol] = []
  private var displayLink: CADisplayLink?
  private var pendingDx: Double = 0
  private var pendingDy: Double = 0

  static func register(with registrar: FlutterPluginRegistrar) {
    let bridge = HardwareMouseBridge()
    let channel = FlutterEventChannel(name: "remotedesk/hardware_mouse", binaryMessenger: registrar.messenger())
    channel.setStreamHandler(bridge)
    instance = bridge
  }

  func onListen(withArguments arguments: Any?, eventSink events: @escaping FlutterEventSink) -> FlutterError? {
    sink = events
    guard #available(iOS 14.0, *) else {
      events(["t": "state", "connected": 0, "supported": false])
      return nil
    }
    let center = NotificationCenter.default
    observers.append(center.addObserver(forName: .GCMouseDidConnect, object: nil, queue: .main) { [weak self] note in
      if let mouse = note.object as? GCMouse { self?.attach(mouse) }
      self?.sendState()
    })
    observers.append(center.addObserver(forName: .GCMouseDidDisconnect, object: nil, queue: .main) { [weak self] _ in
      self?.sendState()
    })
    GCMouse.mice().forEach { attach($0) }
    sendState()

    let link = CADisplayLink(target: self, selector: #selector(flush))
    link.add(to: .main, forMode: .common)
    displayLink = link
    return nil
  }

  func onCancel(withArguments arguments: Any?) -> FlutterError? {
    observers.forEach { NotificationCenter.default.removeObserver($0) }
    observers.removeAll()
    displayLink?.invalidate()
    displayLink = nil
    if #available(iOS 14.0, *) { GCMouse.mice().forEach { detach($0) } }
    sink = nil
    return nil
  }

  @available(iOS 14.0, *)
  private func attach(_ mouse: GCMouse) {
    guard let input = mouse.mouseInput else { return }
    input.mouseMovedHandler = { [weak self] _, deltaX, deltaY in
      // GameController reports +y upwards; the PC expects screen coordinates (+y down).
      self?.pendingDx += Double(deltaX)
      self?.pendingDy -= Double(deltaY)
    }
    input.leftButton.pressedChangedHandler = { [weak self] _, _, pressed in self?.button(0, pressed) }
    input.rightButton?.pressedChangedHandler = { [weak self] _, _, pressed in self?.button(1, pressed) }
    input.middleButton?.pressedChangedHandler = { [weak self] _, _, pressed in self?.button(2, pressed) }
    for (index, aux) in (input.auxiliaryButtons ?? []).prefix(2).enumerated() {
      aux.pressedChangedHandler = { [weak self] _, _, pressed in self?.button(3 + index, pressed) }
    }
    input.scroll.valueChangedHandler = { [weak self] _, x, y in
      guard x != 0 || y != 0 else { return }
      self?.flush()
      self?.sink?(["t": "scroll", "dx": Double(x), "dy": Double(y)])
    }
  }

  @available(iOS 14.0, *)
  private func detach(_ mouse: GCMouse) {
    guard let input = mouse.mouseInput else { return }
    input.mouseMovedHandler = nil
    input.leftButton.pressedChangedHandler = nil
    input.rightButton?.pressedChangedHandler = nil
    input.middleButton?.pressedChangedHandler = nil
    input.auxiliaryButtons?.forEach { $0.pressedChangedHandler = nil }
    input.scroll.valueChangedHandler = nil
  }

  private func button(_ index: Int, _ down: Bool) {
    flush() // keep ordering: motion before the click
    sink?(["t": "button", "b": index, "down": down])
  }

  @objc private func flush() {
    guard pendingDx != 0 || pendingDy != 0 else { return }
    sink?(["t": "move", "dx": pendingDx, "dy": pendingDy])
    pendingDx = 0
    pendingDy = 0
  }

  private func sendState() {
    guard #available(iOS 14.0, *) else { return }
    sink?(["t": "state", "connected": GCMouse.mice().count, "supported": true])
  }
}
