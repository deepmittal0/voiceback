import CoreBluetooth
import UIKit
import WebKit

// Separate from Meta camera permissions. This adapter only reads HRS 180D / 2A37.
@MainActor
final class Pulse: NSObject, WKScriptMessageHandlerWithReply, @preconcurrency CBCentralManagerDelegate, @preconcurrency CBPeripheralDelegate {
  var origin: URL?
  weak var view: WKWebView?
  private var manager: CBCentralManager?
  private var devices: [String: CBPeripheral] = [:]
  private var selected: CBPeripheral?
  private var latest: [String: Any]?
  private var scanning = false
  private var epoch = 0
  private let service = CBUUID(string: "180D")
  private let measurement = CBUUID(string: "2A37")
  override init() {
    super.init()
    NotificationCenter.default.addObserver(self,selector:#selector(leaving(_:)),name:UIApplication.willResignActiveNotification,object:nil)
  }
  @objc private func leaving(_ notification: Notification) { reset(notify: true) }
  func reset(notify: Bool) {
    let wasActive = manager != nil
    epoch += 1
    latest = nil
    scanning = false
    manager?.stopScan()
    if let selected { selected.delegate = nil; manager?.cancelPeripheralConnection(selected) }
    selected = nil
    manager?.delegate = nil
    manager = nil
    devices.removeAll()
    if notify && wasActive {
      view?.evaluateJavaScript("window.dispatchEvent(new Event('voiceback-pulse-lost'))",completionHandler:nil)
    }
  }
  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
    guard message.frameInfo.isMainFrame, let origin, message.frameInfo.request.url == origin,
          let command = message.body as? [String:String] else { replyHandler(nil,"Invalid request."); return }
    switch command["action"] {
    case "scan":
      reset(notify:false)
      scanning = true
      manager = CBCentralManager(delegate:self,queue:.main)
      let ticket = epoch
      Task {
        try? await Task.sleep(for:.seconds(15))
        if ticket == epoch { manager?.stopScan(); scanning = false }
      }
      replyHandler(true,nil)
    case "state":
      guard manager != nil else { replyHandler(nil,"Pulse unavailable."); return }
      let choices = devices.sorted { $0.key < $1.key }.map { ["id":$0.key, "name":$0.value.name ?? "Heart rate sensor"] }
      var state: [String:Any] = ["devices":choices, "scanning":scanning]
      if let latest { state["sample"] = latest }
      replyHandler(state,nil)
    case "select":
      guard let key = command["id"],let device = devices[key],selected == nil,manager?.state == .poweredOn else { replyHandler(nil,"Sensor unavailable."); return }
      manager?.stopScan(); scanning = false
      selected = device; device.delegate = self
      manager?.connect(device,options:nil); replyHandler(true,nil)
    case "stop": reset(notify:false);replyHandler(true,nil)
    default: replyHandler(nil,"Unknown pulse action.")
    }
  }
  func centralManagerDidUpdateState(_ central: CBCentralManager) {
    guard central === manager else { return }
    switch central.state {
    case .poweredOn: if scanning { central.scanForPeripherals(withServices:[service]) }
    case .unknown, .resetting: break
    default: reset(notify:true)
    }
  }
  func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String:Any], rssi RSSI:NSNumber) {
    if central === manager && scanning { devices[peripheral.identifier.uuidString] = peripheral }
  }
  func centralManager(_ central: CBCentralManager, didConnect peripheral:CBPeripheral) {
    if central === manager && selected === peripheral { peripheral.discoverServices([service]) }
  }
  func centralManager(_ central: CBCentralManager, didFailToConnect peripheral:CBPeripheral,error:Error?) {
    if central === manager && selected === peripheral { reset(notify:true) }
  }
  func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral:CBPeripheral,error:Error?) {
    if central === manager && selected === peripheral { reset(notify:true) }
  }
  func peripheral(_ peripheral:CBPeripheral,didDiscoverServices error:Error?) {
    guard peripheral === selected else { return }
    guard error == nil,let svc = peripheral.services?.first(where: { $0.uuid == service }) else { reset(notify:true);return }
    peripheral.discoverCharacteristics([measurement],for:svc)
  }
  func peripheral(_ peripheral:CBPeripheral,didDiscoverCharacteristicsFor service:CBService,error:Error?) {
    guard peripheral === selected else { return }
    guard error == nil,let ch = service.characteristics?.first(where: { $0.uuid == measurement }),ch.properties.contains(.notify) else { reset(notify:true);return }
    peripheral.setNotifyValue(true,for:ch)
  }
  func peripheral(_ peripheral:CBPeripheral,didUpdateNotificationStateFor characteristic:CBCharacteristic,error:Error?) {
    if peripheral === selected && (error != nil || !characteristic.isNotifying) { reset(notify:true) }
  }
  func peripheral(_ peripheral:CBPeripheral,didUpdateValueFor characteristic:CBCharacteristic,error:Error?) {
    guard selected === peripheral,characteristic.uuid == measurement else { return }
    guard error == nil,let bytes=characteristic.value,bytes.count <= 64 else { reset(notify:true);return }
    latest = ["bytes":Array(bytes),"time":Date().timeIntervalSince1970*1000]
  }
}
