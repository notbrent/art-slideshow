import ExpoModulesCore
import UIKit
#if os(tvOS)
import AVKit
#endif

public final class TvDisplayModeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TvDisplayMode")

    AsyncFunction("getDisplayModeAsync") { () -> [String: Any] in
      return await MainActor.run {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let keyWindow = scenes
          .flatMap { $0.windows }
          .first { $0.isKeyWindow } ?? scenes.first?.windows.first

        let screen = keyWindow?.windowScene?.screen ?? UIScreen.main
        let currentHeadroom = Double(screen.currentEDRHeadroom)
        let potentialHeadroom = Double(screen.potentialEDRHeadroom)
        let isOutputtingHDR = currentHeadroom > 1.01

        var result: [String: Any] = [
          "currentEDRHeadroom": currentHeadroom,
          "potentialEDRHeadroom": potentialHeadroom,
          "isOutputtingHDR": isOutputtingHDR,
          "isDisplayModeSwitchInProgress": false
        ]

        #if os(tvOS)
        if let displayManager = keyWindow?.avDisplayManager {
          result["isMatchContentEnabled"] = displayManager.isDisplayCriteriaMatchingEnabled
          result["isDisplayModeSwitchInProgress"] = displayManager.isDisplayModeSwitchInProgress
        }
        #endif

        return result
      }
    }
  }
}
