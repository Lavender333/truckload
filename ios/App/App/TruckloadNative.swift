import UIKit
import Capacitor
import AuthenticationServices
import CryptoKit
import Security
import StoreKit

class TruckloadViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(TruckloadNativePlugin())
    }
}

@objc(TruckloadNativePlugin)
public class TruckloadNativePlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public let identifier = "TruckloadNativePlugin"
    public let jsName = "TruckloadNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "capabilities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "haptic", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sessionGet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sessionSet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sessionRemove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "environment", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "products", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manage", returnType: CAPPluginReturnPromise)
    ]
    private var appleEnabled: Bool { Bundle.main.object(forInfoDictionaryKey: "TruckloadAppleSignInEnabled") as? Bool == true }
    private var sandboxOnly: Bool { Bundle.main.object(forInfoDictionaryKey: "TruckloadSubscriptionSandboxOnly") as? Bool == true }
    // The current checkout is only approved for sandbox purchase testing. A
    // future paid release must deliberately remove this guard after all gates.
    private var subscriptionsEnabled: Bool {
        (Bundle.main.object(forInfoDictionaryKey: "TruckloadSubscriptionsEnabled") as? Bool == true)
    }
    private var pending: CAPPluginCall?
    private var transactionUpdatesTask: Task<Void, Never>?
    public override func load() {
        super.load()
        guard subscriptionsEnabled, #available(iOS 15.0, *) else { return }
        transactionUpdatesTask = Task { @MainActor [weak self] in
            for await result in Transaction.updates {
                guard !Task.isCancelled else { break }
                if case .verified(let transaction) = result,
                   TruckloadStore.ids.contains(transaction.productID) {
                    // No receipt/account data is exposed here. Reconcile via authenticated restore.
                    self?.notifyListeners("subscriptionUpdated", data: [:])
                }
            }
        }
    }
    deinit { transactionUpdatesTask?.cancel() }

    private var nonce: String?
    private var controller: ASAuthorizationController?
    private var anchor: UIWindow?

    @objc func capabilities(_ call: CAPPluginCall) {
        var store = false
        if #available(iOS 15.0, *) { store = subscriptionsEnabled }
        call.resolve(["appleSignIn": appleEnabled, "subscriptions": store, "subscriptionSandboxOnly": sandboxOnly, "haptics": true])
    }

    @objc func haptic(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            switch call.getString("kind") {
            case "selection": UISelectionFeedbackGenerator().selectionChanged()
            case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
            default: break
            }
            call.resolve()
        }
    }

    @objc func signIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.appleEnabled, self.pending == nil,
                  let window = self.bridge?.viewController?.viewIfLoaded?.window else {
                call.reject("Apple sign-in is unavailable or already in progress."); return
            }
            var bytes = [UInt8](repeating: 0, count: 32)
            let result = bytes.withUnsafeMutableBytes { buffer in
                SecRandomCopyBytes(kSecRandomDefault, buffer.count, buffer.baseAddress!)
            }
            guard result == errSecSuccess else { call.reject("Could not securely start sign-in."); return }
            let nonce = bytes.map { String(format: "%02x", $0) }.joined()
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.email, .fullName]
            request.nonce = SHA256.hash(data: Data(nonce.utf8)).map { String(format: "%02x", $0) }.joined()
            let controller = ASAuthorizationController(authorizationRequests: [request])
            self.pending = call; self.nonce = nonce; self.anchor = window; self.controller = controller
            controller.delegate = self; controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return anchor ?? ASPresentationAnchor()
    }

    private func clearAuthorization() {
        pending = nil; nonce = nil; anchor = nil; controller = nil
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        defer { clearAuthorization() }
        guard let call = pending, let nonce = nonce,
              let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let data = credential.identityToken, let token = String(data: data, encoding: .utf8) else {
            pending?.reject("Apple did not return a valid identity token."); return
        }
        call.resolve(["status": "authorized", "token": token, "nonce": nonce, "firstName": credential.fullName?.givenName ?? "", "lastName": credential.fullName?.familyName ?? ""])
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        defer { clearAuthorization() }
        if (error as? ASAuthorizationError)?.code == .canceled { pending?.resolve(["status": "cancelled"]) }
        else { pending?.reject("Apple sign-in could not be completed. Please try again.") }
    }

    // Only the Supabase auth session is stored here; the browser never gets a native Keychain API.
    private func sessionQuery(_ call: CAPPluginCall) -> [String: Any]? {
        guard let key = call.getString("key"),
              ["truckload-native-auth-v1", "truckload-native-auth-v1-code-verifier", "truckload-native-auth-v1-user"].contains(key) else {
            call.reject("Session storage is unavailable."); return nil
        }
        return [kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: subscriptionsEnabled && sandboxOnly ? "online.truelavender.truckload.sandbox.auth" : "online.truelavender.truckload.auth",
                kSecAttrAccount as String: key]
    }
    @objc func sessionGet(_ call: CAPPluginCall) {
        guard var query = sessionQuery(call) else { return }
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        let result = SecItemCopyMatching(query as CFDictionary, &item)
        if result == errSecItemNotFound { call.resolve(["value": NSNull()]); return }
        guard result == errSecSuccess, let data = item as? Data, let value = String(data: data, encoding: .utf8) else {
            call.reject("Secure session could not be read."); return
        }
        call.resolve(["value": value])
    }
    @objc func sessionSet(_ call: CAPPluginCall) {
        guard var query = sessionQuery(call) else { return }
        guard let value = call.getString("value") else { call.reject("Missing session."); return }
        let data = Data(value.utf8)
        var result = SecItemUpdate(query as CFDictionary, [kSecValueData as String: data] as CFDictionary)
        if result == errSecItemNotFound {
            query[kSecValueData as String] = data
            query[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            result = SecItemAdd(query as CFDictionary, nil)
        }
        if result == errSecSuccess { call.resolve() } else { call.reject("Secure session could not be saved.") }
    }
    @objc func sessionRemove(_ call: CAPPluginCall) {
        guard let query = sessionQuery(call) else { return }
        let result = SecItemDelete(query as CFDictionary)
        if result == errSecSuccess || result == errSecItemNotFound { call.resolve() } else { call.reject("Secure session could not be removed.") }
    }

    @available(iOS 15.0, *)
    private func storeEnvironment() async throws -> String {
        let environment: String
        if #available(iOS 16.0, *) {
            guard case .verified(let transaction) = try await AppTransaction.shared else {
                throw NSError(domain: "TruckloadStore", code: 4)
            }
            if transaction.environment == .sandbox { environment = "Sandbox" }
            else if transaction.environment == .production { environment = "Production" }
            else { throw NSError(domain: "TruckloadStore", code: 4) }
        } else {
            // iOS 15 receipt name is only a routing hint. The server verifies
            // every signed transaction in exactly the selected environment.
            guard let receipt = Bundle.main.appStoreReceiptURL,
                  FileManager.default.fileExists(atPath: receipt.path) else {
                throw NSError(domain: "TruckloadStore", code: 4)
            }
            if receipt.lastPathComponent == "sandboxReceipt" { environment = "Sandbox" }
            else if receipt.lastPathComponent == "receipt" { environment = "Production" }
            else { throw NSError(domain: "TruckloadStore", code: 4) }
        }
        if sandboxOnly && environment != "Sandbox" { throw NSError(domain: "TruckloadStore", code: 5) }
        return environment
    }
    @objc func environment(_ call: CAPPluginCall) {
        guard subscriptionsEnabled, #available(iOS 15.0, *) else { call.reject("Subscriptions are not available."); return }
        Task { @MainActor in
            do { call.resolve(["environment": try await self.storeEnvironment()]) }
            catch { call.reject("App Store environment could not be confirmed."); }
        }
    }

    @objc func products(_ call: CAPPluginCall) {
        guard subscriptionsEnabled, #available(iOS 15.0, *) else { call.reject("Subscriptions are not available."); return }
        Task { @MainActor in
            do { _ = try await self.storeEnvironment(); call.resolve(["products": try await TruckloadStore.products()]) }
            catch { call.reject("Could not load App Store plans. Try again.") }
        }
    }
    @objc func purchase(_ call: CAPPluginCall) {
        guard subscriptionsEnabled, #available(iOS 15.0, *),
              let id = call.getString("productId"), let account = call.getString("accountId").flatMap(UUID.init(uuidString:)) else {
            call.reject("Subscriptions are not available."); return
        }
        Task { @MainActor in
            do { _ = try await self.storeEnvironment(); call.resolve(try await TruckloadStore.purchase(id: id, account: account)) }
            catch { call.reject("Purchase could not be confirmed. Check your App Store account or restore purchases.") }
        }
    }
    @objc func restore(_ call: CAPPluginCall) {
        guard subscriptionsEnabled, #available(iOS 15.0, *),
              let account = call.getString("accountId").flatMap(UUID.init(uuidString:)) else {
            call.reject("Subscriptions are not available."); return
        }
        Task { @MainActor in
            do { _ = try await self.storeEnvironment(); call.resolve(try await TruckloadStore.restore(account: account, sync: call.getBool("sync") == true)) }
            catch { call.reject("Purchases could not be restored. Try again.") }
        }
    }
    @objc func finish(_ call: CAPPluginCall) {
        guard subscriptionsEnabled, #available(iOS 15.0, *),
              let account = call.getString("accountId").flatMap(UUID.init(uuidString:)), let id = call.getString("transactionId") else {
            call.reject("Subscriptions are not available."); return
        }
        Task { @MainActor in
            for await result in Transaction.unfinished {
                if case .verified(let transaction) = result,
                   String(transaction.id) == id, transaction.appAccountToken == account,
                   TruckloadStore.ids.contains(transaction.productID) {
                    await transaction.finish(); break
                }
            }
            call.resolve()
        }
    }
    @objc func manage(_ call: CAPPluginCall) {
        guard subscriptionsEnabled, #available(iOS 15.0, *) else { call.reject("Subscriptions are not available."); return }
        Task { @MainActor in
            guard let scene = self.bridge?.viewController?.viewIfLoaded?.window?.windowScene else {
                call.reject("Open Truckload to manage subscriptions."); return
            }
            do { try await AppStore.showManageSubscriptions(in: scene); call.resolve() }
            catch { call.reject("Could not open App Store subscription settings.") }
        }
    }
}

@available(iOS 15.0, *)
private enum TruckloadStore {
    static let monthly = "online.truelavender.truckload.monthly"
    static let annual = "online.truelavender.truckload.annual"
    static let ids = [monthly, annual]
    static func valid(_ product: Product) -> Bool {
        guard product.type == .autoRenewable, let sub = product.subscription, sub.subscriptionPeriod.value == 1 else { return false }
        return (product.id == monthly && sub.subscriptionPeriod.unit == .month)
            || (product.id == annual && sub.subscriptionPeriod.unit == .year)
    }
    static func oneMonthTrial(_ offer: Product.SubscriptionOffer?) -> Bool {
        guard let offer = offer else { return false }
        return offer.paymentMode == .freeTrial && offer.period.unit == .month
            && offer.period.value == 1 && offer.periodCount == 1
    }
    static func products() async throws -> [[String: Any]] {
        var rows: [[String: Any]] = []
        for product in try await Product.products(for: ids) where valid(product) {
            guard let sub = product.subscription else { continue }
            let offerConfigured = oneMonthTrial(sub.introductoryOffer)
            // An incorrectly configured monthly/annual offer prevents purchase.
            guard (product.id == monthly && offerConfigured)
                || (product.id == annual && sub.introductoryOffer == nil) else { continue }
            var trial = false
            if offerConfigured { trial = await sub.isEligibleForIntroOffer }
            rows.append(["id": product.id, "price": product.displayPrice, "period": product.id == monthly ? "month" : "year",
                         "offerConfigured": offerConfigured, "trial": trial])
        }
        return rows.sorted { ($0["period"] as? String) == "month" && ($1["period"] as? String) == "year" }
    }
    static func payload(_ result: VerificationResult<Transaction>, account: UUID) -> [String: Any]? {
        guard case .verified(let transaction) = result, ids.contains(transaction.productID),
              transaction.appAccountToken == account else { return nil }
        return ["transactionId": String(transaction.id), "signedTransaction": result.jwsRepresentation]
    }
    static func purchase(id: String, account: UUID) async throws -> [String: Any] {
        guard ids.contains(id), let product = try await Product.products(for: [id]).first, valid(product),
              let sub = product.subscription,
              (id == monthly && oneMonthTrial(sub.introductoryOffer))
                || (id == annual && sub.introductoryOffer == nil) else {
            throw NSError(domain: "TruckloadStore", code: 1)
        }
        switch try await product.purchase(options: [.appAccountToken(account)]) {
        case .success(let result):
            guard let row = payload(result, account: account) else { throw NSError(domain: "TruckloadStore", code: 2) }
            return ["status": "verified", "transaction": row]
        case .pending: return ["status": "pending"]
        case .userCancelled: return ["status": "cancelled"]
        @unknown default: throw NSError(domain: "TruckloadStore", code: 3)
        }
    }
    static func restore(account: UUID, sync: Bool) async throws -> [String: Any] {
        if sync { try await AppStore.sync() }
        var rows: [String: [String: Any]] = [:]
        var otherAccount = false
        for await result in Transaction.currentEntitlements {
            if let row = payload(result, account: account), let id = row["transactionId"] as? String { rows[id] = row }
            else if case .verified(let transaction) = result, ids.contains(transaction.productID) { otherAccount = true }
        }
        for await result in Transaction.unfinished {
            if let row = payload(result, account: account), let id = row["transactionId"] as? String { rows[id] = row }
        }
        return ["transactions": Array(rows.values), "otherAccount": otherAccount]
    }
}


