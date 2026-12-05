import ExpoModulesCore
import UIKit
#if os(tvOS)
import AVKit
#endif

public final class TvDisplayModeModule: Module {
  private var thermalObserver: NSObjectProtocol?
  private var resignActiveObserver: NSObjectProtocol?
  private var becomeActiveObserver: NSObjectProtocol?
  private var enterBackgroundObserver: NSObjectProtocol?
  #if os(tvOS)
  private var displaySettingsObserver: NSObjectProtocol?
  private var switchKvoObservation: NSKeyValueObservation?
  private var criteriaKvoObservation: NSKeyValueObservation?
  private weak var observedDisplayManager: AVDisplayManager?
  #endif

  private var watchdogTimer: Timer?
  private var watchdogGeneration: Int = 0
  private var watchdogDeadlineMonotonic: TimeInterval = 0
  private var blankOverlayView: UIView?
  private var desiredIdleTimerDisabled: Bool = false

  public func definition() -> ModuleDefinition {
    Name("TvDisplayMode")

    Events("onDisplayModeChange", "onThermalStateChange", "onWatchdogBlanked")

    OnStartObserving {
      Task { @MainActor in
        self.startNativeObservers()
      }
    }

    OnStopObserving {
      Task { @MainActor in
        self.stopNativeObservers()
      }
    }

    OnDestroy {
      Task { @MainActor in
        self.desiredIdleTimerDisabled = false
        UIApplication.shared.isIdleTimerDisabled = false
        self.stopNativeObservers()
        self.disarmWatchdogInternal(removeCover: true)
      }
    }

    /**
     * Atomically controls `UIApplication.shared.isIdleTimerDisabled` on the main actor without
     * ever toggling `false -> true` while active (which can let tvOS PineBoard trigger the
     * screensaver once the system idle duration has elapsed).
     */
    AsyncFunction("setIdleTimerDisabledAsync") { (disabled: Bool) -> Bool in
      return await MainActor.run {
        self.startNativeObservers()
        self.desiredIdleTimerDisabled = disabled
        let shouldDisable = disabled && self.blankOverlayView == nil && UIApplication.shared.applicationState == .active
        UIApplication.shared.isIdleTimerDisabled = shouldDisable
        return UIApplication.shared.isIdleTimerDisabled
      }
    }

    AsyncFunction("getDisplayModeAsync") { () -> [String: Any] in
      return await MainActor.run {
        self.attachDisplayManagerObserversIfNeeded()
        return self.buildDisplaySnapshot()
      }
    }

    /**
     * Arms a monotonic native exposure watchdog on the main thread.
     * Rejects stale generations (including any generation older than the last disarm).
     * If JS stalls past `ttlMs`, Swift covers the key window in pure black above all views,
     * releases `isIdleTimerDisabled`, and emits `onWatchdogBlanked`.
     */
    AsyncFunction("armExposureWatchdogAsync") { (generation: Int, ttlMs: Double) -> Bool in
      return await MainActor.run {
        guard generation > self.watchdogGeneration else {
          return false
        }
        self.watchdogGeneration = generation
        self.removeBlankOverlay()
        if self.desiredIdleTimerDisabled && UIApplication.shared.applicationState == .active {
          UIApplication.shared.isIdleTimerDisabled = true
        }

        let clampedSeconds = max(1.0, min(ttlMs / 1000.0, 600.0))
        self.watchdogDeadlineMonotonic = CACurrentMediaTime() + clampedSeconds
        self.scheduleWatchdogTimer(seconds: clampedSeconds, forGeneration: generation)
        return true
      }
    }

    /**
     * Disarms the native exposure watchdog at `generation` so any older in-flight arm call
     * is rejected. Optionally keeps the pure-black cover active until JS clears the stage.
     */
    AsyncFunction("disarmExposureWatchdogAsync") { (generation: Int, keepBlankCover: Bool) -> Void in
      await MainActor.run {
        if generation >= self.watchdogGeneration {
          self.watchdogGeneration = generation
        }
        self.disarmWatchdogInternal(removeCover: !keepBlankCover)
        if keepBlankCover {
          self.desiredIdleTimerDisabled = false
          self.showBlankOverlay()
          UIApplication.shared.isIdleTimerDisabled = false
        }
      }
    }
  }

  @MainActor
  private func scheduleWatchdogTimer(seconds: TimeInterval, forGeneration generation: Int) {
    watchdogTimer?.invalidate()
    watchdogTimer = Timer.scheduledTimer(withTimeInterval: max(0.05, seconds), repeats: false) { [weak self] _ in
      Task { @MainActor in
        self?.handleWatchdogExpired(forGeneration: generation)
      }
    }
  }

  @MainActor
  private func findKeyWindow() -> UIWindow? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    return scenes
      .flatMap { $0.windows }
      .first { $0.isKeyWindow } ?? scenes.first?.windows.first
  }

  @MainActor
  private func thermalStateString() -> String {
    switch ProcessInfo.processInfo.thermalState {
    case .nominal: return "nominal"
    case .fair: return "fair"
    case .serious: return "serious"
    case .critical: return "critical"
    @unknown default: return "nominal"
    }
  }

  @MainActor
  private func buildDisplaySnapshot() -> [String: Any] {
    let keyWindow = findKeyWindow()
    let screen = keyWindow?.windowScene?.screen ?? UIScreen.main
    let currentHeadroom = Double(screen.currentEDRHeadroom)
    let potentialHeadroom = Double(screen.potentialEDRHeadroom)
    let isOutputtingHDR = currentHeadroom > 1.01
    var isSwitching = false
    var matchEnabled: Bool? = nil

    #if os(tvOS)
    if let displayManager = keyWindow?.avDisplayManager {
      matchEnabled = displayManager.isDisplayCriteriaMatchingEnabled
      isSwitching = displayManager.isDisplayModeSwitchInProgress
    }
    #endif

    let displayState: String
    if isSwitching {
      displayState = "switching"
    } else if isOutputtingHDR {
      displayState = "hdr"
    } else {
      displayState = "sdr"
    }

    var result: [String: Any] = [
      "currentEDRHeadroom": currentHeadroom,
      "potentialEDRHeadroom": potentialHeadroom,
      "isOutputtingHDR": isOutputtingHDR,
      "isDisplayModeSwitchInProgress": isSwitching,
      "displayState": displayState,
      "thermalState": thermalStateString()
    ]
    if let matchEnabled {
      result["isMatchContentEnabled"] = matchEnabled
    }
    return result
  }

  @MainActor
  private func emitDisplayModeSnapshot() {
    sendEvent("onDisplayModeChange", buildDisplaySnapshot())
  }

  @MainActor
  private func attachDisplayManagerObserversIfNeeded() {
    #if os(tvOS)
    guard let displayManager = findKeyWindow()?.avDisplayManager else { return }
    if observedDisplayManager === displayManager { return }

    switchKvoObservation?.invalidate()
    criteriaKvoObservation?.invalidate()
    observedDisplayManager = displayManager

    switchKvoObservation = displayManager.observe(\.isDisplayModeSwitchInProgress, options: [.new]) { [weak self] _, _ in
      Task { @MainActor in
        self?.emitDisplayModeSnapshot()
      }
    }
    criteriaKvoObservation = displayManager.observe(\.isDisplayCriteriaMatchingEnabled, options: [.new]) { [weak self] _, _ in
      Task { @MainActor in
        self?.emitDisplayModeSnapshot()
      }
    }
    #endif
  }

  @MainActor
  private func startNativeObservers() {
    attachDisplayManagerObserversIfNeeded()

    if thermalObserver == nil {
      thermalObserver = NotificationCenter.default.addObserver(
        forName: ProcessInfo.thermalStateDidChangeNotification,
        object: nil,
        queue: .main
      ) { [weak self] _ in
        Task { @MainActor in
          guard let self else { return }
          self.sendEvent("onThermalStateChange", [
            "thermalState": self.thermalStateString()
          ])
        }
      }
    }

    if resignActiveObserver == nil {
      resignActiveObserver = NotificationCenter.default.addObserver(
        forName: UIApplication.willResignActiveNotification,
        object: nil,
        queue: .main
      ) { [weak self] _ in
        Task { @MainActor in
          // Pause timer & release idle timer while Control Center / Siri is up,
          // preserving `watchdogDeadlineMonotonic` so `didBecomeActive` resumes the exact deadline.
          UIApplication.shared.isIdleTimerDisabled = false
          self?.watchdogTimer?.invalidate()
          self?.watchdogTimer = nil
        }
      }
    }

    if becomeActiveObserver == nil {
      becomeActiveObserver = NotificationCenter.default.addObserver(
        forName: UIApplication.didBecomeActiveNotification,
        object: nil,
        queue: .main
      ) { [weak self] _ in
        Task { @MainActor in
          guard let self else { return }
          if self.watchdogDeadlineMonotonic > 0 {
            let remaining = self.watchdogDeadlineMonotonic - CACurrentMediaTime()
            let gen = self.watchdogGeneration
            if remaining <= 0.1 {
              self.handleWatchdogExpired(forGeneration: gen)
            } else {
              self.scheduleWatchdogTimer(seconds: remaining, forGeneration: gen)
            }
          }
          if self.desiredIdleTimerDisabled && self.blankOverlayView == nil {
            UIApplication.shared.isIdleTimerDisabled = true
          }
        }
      }
    }

    if enterBackgroundObserver == nil {
      enterBackgroundObserver = NotificationCenter.default.addObserver(
        forName: UIApplication.didEnterBackgroundNotification,
        object: nil,
        queue: .main
      ) { [weak self] _ in
        Task { @MainActor in
          UIApplication.shared.isIdleTimerDisabled = false
          self?.disarmWatchdogInternal(removeCover: true)
        }
      }
    }

    #if os(tvOS)
    if displaySettingsObserver == nil {
      displaySettingsObserver = NotificationCenter.default.addObserver(
        forName: NSNotification.Name.AVDisplayManagerModeSwitchSettingsChanged,
        object: nil,
        queue: .main
      ) { [weak self] _ in
        Task { @MainActor in
          self?.attachDisplayManagerObserversIfNeeded()
          self?.emitDisplayModeSnapshot()
        }
      }
    }
    #endif
  }

  @MainActor
  private func stopNativeObservers() {
    if let o = thermalObserver {
      NotificationCenter.default.removeObserver(o)
      thermalObserver = nil
    }
    if let o = resignActiveObserver {
      NotificationCenter.default.removeObserver(o)
      resignActiveObserver = nil
    }
    if let o = becomeActiveObserver {
      NotificationCenter.default.removeObserver(o)
      becomeActiveObserver = nil
    }
    if let o = enterBackgroundObserver {
      NotificationCenter.default.removeObserver(o)
      enterBackgroundObserver = nil
    }
    #if os(tvOS)
    if let o = displaySettingsObserver {
      NotificationCenter.default.removeObserver(o)
      displaySettingsObserver = nil
    }
    switchKvoObservation?.invalidate()
    switchKvoObservation = nil
    criteriaKvoObservation?.invalidate()
    criteriaKvoObservation = nil
    observedDisplayManager = nil
    #endif
  }

  @MainActor
  private func handleWatchdogExpired(forGeneration generation: Int) {
    guard generation == watchdogGeneration, watchdogDeadlineMonotonic > 0 else { return }
    let now = CACurrentMediaTime()
    if now + 0.25 < watchdogDeadlineMonotonic {
      return
    }
    watchdogTimer?.invalidate()
    watchdogTimer = nil
    watchdogDeadlineMonotonic = 0
    desiredIdleTimerDisabled = false
    showBlankOverlay()
    UIApplication.shared.isIdleTimerDisabled = false
    sendEvent("onWatchdogBlanked", [
      "generation": generation
    ])
  }

  @MainActor
  private func disarmWatchdogInternal(removeCover: Bool) {
    watchdogTimer?.invalidate()
    watchdogTimer = nil
    watchdogDeadlineMonotonic = 0
    if removeCover {
      removeBlankOverlay()
    }
  }

  @MainActor
  private func showBlankOverlay() {
    guard let window = findKeyWindow() else { return }
    if let existing = blankOverlayView {
      existing.frame = window.bounds
      window.bringSubviewToFront(existing)
      return
    }
    let cover = UIView(frame: window.bounds)
    cover.backgroundColor = .black
    cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    cover.isUserInteractionEnabled = false
    window.addSubview(cover)
    blankOverlayView = cover
  }

  @MainActor
  private func removeBlankOverlay() {
    blankOverlayView?.removeFromSuperview()
    blankOverlayView = nil
  }
}
