import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

export type TvDisplayState = 'switching' | 'sdr' | 'hdr' | 'unknown';
export type TvThermalState = 'nominal' | 'fair' | 'serious' | 'critical';

export type TvDisplayModeInfo = {
  /** Current Extended Dynamic Range headroom. `1.0` = SDR; `> 1.01` = HDR output is active. */
  currentEDRHeadroom: number;
  /** Maximum HDR headroom the connected TV advertises (`1.0` on SDR TVs, typically `2.0–8.0` on OLED/HDR TVs). */
  potentialEDRHeadroom: number;
  /** True when the Apple TV is actively driving the screen in HDR (`currentEDRHeadroom > 1.01`). */
  isOutputtingHDR: boolean;
  /** True when tvOS "Match Content" (Dynamic Range / Frame Rate) is enabled (`null` if unavailable). */
  isMatchContentEnabled: boolean | null;
  /** True while the Apple TV is mid-HDMI display mode switch. */
  isDisplayModeSwitchInProgress: boolean;
  /** Explicit display state distinguishing switching, SDR, HDR, and unknown (bridge/non-tvOS). */
  displayState: TvDisplayState;
  /** Apple TV thermal pressure state from `ProcessInfo.thermalState`. */
  thermalState: TvThermalState;
};

type NativeTvDisplayModeModule = {
  getDisplayModeAsync(): Promise<Record<string, unknown>>;
  setIdleTimerDisabledAsync(disabled: boolean): Promise<boolean>;
  armExposureWatchdogAsync(generation: number, ttlMs: number): Promise<boolean>;
  disarmExposureWatchdogAsync(generation: number, keepBlankCover: boolean): Promise<void>;
  addListener?(eventName: string, listener: (payload: Record<string, unknown>) => void): EventSubscription;
};

const NativeTvDisplayMode = requireOptionalNativeModule<NativeTvDisplayModeModule>('TvDisplayMode');

const UNKNOWN_DISPLAY_MODE: TvDisplayModeInfo = {
  currentEDRHeadroom: 1.0,
  potentialEDRHeadroom: 1.0,
  isOutputtingHDR: false,
  isMatchContentEnabled: null,
  isDisplayModeSwitchInProgress: false,
  displayState: 'unknown',
  thermalState: 'nominal',
};

function parseThermalState(raw: unknown): TvThermalState {
  if (raw === 'fair' || raw === 'serious' || raw === 'critical') return raw;
  return 'nominal';
}

function parseDisplayMode(raw: Record<string, unknown>): TvDisplayModeInfo {
  const currentEDRHeadroom =
    typeof raw.currentEDRHeadroom === 'number' ? raw.currentEDRHeadroom : 1.0;
  const potentialEDRHeadroom =
    typeof raw.potentialEDRHeadroom === 'number' ? raw.potentialEDRHeadroom : 1.0;
  const isOutputtingHDR = Boolean(raw.isOutputtingHDR);
  const isDisplayModeSwitchInProgress = Boolean(raw.isDisplayModeSwitchInProgress);
  const rawState = raw.displayState;
  const displayState: TvDisplayState =
    rawState === 'switching' || rawState === 'sdr' || rawState === 'hdr' || rawState === 'unknown'
      ? rawState
      : isDisplayModeSwitchInProgress
        ? 'switching'
        : isOutputtingHDR
          ? 'hdr'
          : 'sdr';

  return {
    currentEDRHeadroom,
    potentialEDRHeadroom,
    isOutputtingHDR,
    isMatchContentEnabled:
      typeof raw.isMatchContentEnabled === 'boolean' ? raw.isMatchContentEnabled : null,
    isDisplayModeSwitchInProgress,
    displayState,
    thermalState: parseThermalState(raw.thermalState),
  };
}

export async function getTvDisplayModeAsync(): Promise<TvDisplayModeInfo> {
  if (!NativeTvDisplayMode) {
    return UNKNOWN_DISPLAY_MODE;
  }
  try {
    const raw = await NativeTvDisplayMode.getDisplayModeAsync();
    return parseDisplayMode(raw);
  } catch {
    return UNKNOWN_DISPLAY_MODE;
  }
}

export function subscribeDisplayModeChange(
  listener: (info: TvDisplayModeInfo) => void
): EventSubscription | null {
  if (!NativeTvDisplayMode?.addListener) return null;
  try {
    return NativeTvDisplayMode.addListener('onDisplayModeChange', (payload) => {
      listener(parseDisplayMode(payload));
    });
  } catch {
    return null;
  }
}

export function subscribeThermalStateChange(
  listener: (state: TvThermalState) => void
): EventSubscription | null {
  if (!NativeTvDisplayMode?.addListener) return null;
  try {
    return NativeTvDisplayMode.addListener('onThermalStateChange', (payload) => {
      listener(parseThermalState(payload.thermalState));
    });
  } catch {
    return null;
  }
}

export function subscribeWatchdogBlanked(
  listener: (generation: number) => void
): EventSubscription | null {
  if (!NativeTvDisplayMode?.addListener) return null;
  try {
    return NativeTvDisplayMode.addListener('onWatchdogBlanked', (payload) => {
      const gen = typeof payload.generation === 'number' ? payload.generation : 0;
      listener(gen);
    });
  } catch {
    return null;
  }
}

export async function setNativeIdleTimerDisabledAsync(disabled: boolean): Promise<boolean | null> {
  if (!NativeTvDisplayMode?.setIdleTimerDisabledAsync) return null;
  try {
    return await NativeTvDisplayMode.setIdleTimerDisabledAsync(disabled);
  } catch {
    return null;
  }
}

export async function armNativeExposureWatchdogAsync(
  generation: number,
  ttlMs: number
): Promise<boolean> {
  if (!NativeTvDisplayMode?.armExposureWatchdogAsync) return false;
  try {
    return await NativeTvDisplayMode.armExposureWatchdogAsync(generation, ttlMs);
  } catch {
    return false;
  }
}

export async function disarmNativeExposureWatchdogAsync(
  generation: number,
  keepBlankCover = false
): Promise<void> {
  if (!NativeTvDisplayMode?.disarmExposureWatchdogAsync) return;
  try {
    await NativeTvDisplayMode.disarmExposureWatchdogAsync(generation, keepBlankCover);
  } catch {
    // Non-fatal on web/non-tvOS
  }
}
