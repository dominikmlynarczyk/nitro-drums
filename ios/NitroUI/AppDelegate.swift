import AVFAudio
import NitroUIApp
import NitroUIDev
import NitroUIRuntime
import UIKit

@main
final class AppDelegate: NitroUIAppDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    nitroUIRegisterAppModules()
    let session = AVAudioSession.sharedInstance()
    try? session.setCategory(.playback, mode: .default)
    try? session.setPreferredIOBufferDuration(0.005)
    try? session.setActive(true)
    registerDevLoader()
    hideFromAccessibilityIfRequested()
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  /// With `NITRODRUM_AX_HIDDEN=1`, hides the app from accessibility once it has launched.
  /// UI automation walks the accessibility tree on the main thread at every tap, which drops
  /// frames in screen recordings. Coordinate taps keep working.
  private func hideFromAccessibilityIfRequested() {
    guard ProcessInfo.processInfo.environment["NITRODRUM_AX_HIDDEN"] == "1" else { return }
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
      for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
        for window in scene.windows { window.accessibilityElementsHidden = true }
      }
    }
  }
}
