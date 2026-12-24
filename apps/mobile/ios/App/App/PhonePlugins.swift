import Capacitor
import LocalAuthentication
import Security

/// অ্যাপের নিজের plugin এখানে bridge-এ বসে
class PhoneViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(SecureStorePlugin())
        bridge?.registerPluginInstance(BiometricLockPlugin())
        bridge?.registerPluginInstance(ThermalPrinterPlugin())
    }
}

/// লগইনের token ও চাবি Keychain-এ; iCloud বা অন্য ফোনে যায় না
@objc(SecureStorePlugin)
class SecureStorePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "SecureStorePlugin"
    let jsName = "SecureStore"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise)
    ]

    private func item(_ key: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "karkhana.store", kSecAttrAccount as String: key]
    }

    @objc func get(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else { return call.reject("key") }
        var query = item(key)
        query[kSecReturnData as String] = true
        var out: AnyObject?
        if SecItemCopyMatching(query as CFDictionary, &out) == errSecSuccess, let data = out as? Data, let text = String(data: data, encoding: .utf8) {
            call.resolve(["value": text])
        } else {
            call.resolve(["value": NSNull()])
        }
    }

    @objc func set(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), let value = call.getString("value") else { return call.reject("key") }
        SecItemDelete(item(key) as CFDictionary)
        var add = item(key)
        add[kSecValueData as String] = Data(value.utf8)
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        if SecItemAdd(add as CFDictionary, nil) == errSecSuccess { call.resolve() } else { call.reject("store") }
    }

    @objc func remove(_ call: CAPPluginCall) {
        if let key = call.getString("key") { SecItemDelete(item(key) as CFDictionary) }
        call.resolve()
    }
}

/// Face ID, Touch ID বা ফোনের PIN
@objc(BiometricLockPlugin)
class BiometricLockPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "BiometricLockPlugin"
    let jsName = "BiometricLock"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "verify", returnType: CAPPluginReturnPromise)]

    @objc func verify(_ call: CAPPluginCall) {
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else { return call.resolve(["ok": false, "why": "none"]) }
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: call.getString("reason") ?? "") { ok, _ in
            call.resolve(ok ? ["ok": true] : ["ok": false, "why": "cancelled"])
        }
    }
}

/// iPhone সাধারণ Bluetooth (SPP) প্রিন্টারে সরাসরি লিখতে দেয় না; পর্দায় PDF দিয়ে প্রিন্টের পথ দেখানো হয়
@objc(ThermalPrinterPlugin)
class ThermalPrinterPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "ThermalPrinterPlugin"
    let jsName = "ThermalPrinter"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "print", returnType: CAPPluginReturnPromise)
    ]

    @objc func list(_ call: CAPPluginCall) { call.reject("unsupported", "UNSUPPORTED") }
    @objc func print(_ call: CAPPluginCall) { call.reject("unsupported", "UNSUPPORTED") }
}
