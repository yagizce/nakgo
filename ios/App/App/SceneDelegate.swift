import UIKit
import Capacitor

#if !DEBUG
#error("NakGo DEV cannot be archived for distribution")
#endif

final class NakGoController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(DevLinks())
    }
}

@objc(DevLinks)
final class DevLinks: CAPPlugin, CAPBridgedPlugin {
    let identifier = "DevLinks"
    let jsName = "DevLinks"
    let pluginMethods = [CAPPluginMethod(name: "openContact", returnType: CAPPluginReturnPromise)]

    @objc func openContact(_ call: CAPPluginCall) {
        guard let phone = call.getString("phone"), phone.utf8.count == 13,
              phone.hasPrefix("+90"), phone.utf8.dropFirst(3).allSatisfy({ (48...57).contains($0) }) else {
            call.reject("Invalid phone")
            return
        }
        let target: String
        switch call.getString("channel") ?? "" {
        case "call": target = "tel:" + phone
        case "whatsapp": target = "https://wa.me/" + String(phone.dropFirst())
        default:
            call.reject("Invalid channel")
            return
        }
        guard let url = URL(string: target) else { call.reject("Invalid URL"); return }
        DispatchQueue.main.async {
            UIApplication.shared.open(url, options: [:]) { success in
                if success { call.resolve() } else { call.reject("No handler") }
            }
        }
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = NakGoController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
