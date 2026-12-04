import { requireOptionalNativeModule } from 'expo-modules-core';

export type TvDisplayModeInfo = {
  /** 1.0 when outputting SDR; > 1.0 (e.g. 2.0–8.0) when actively outputting HDR / Dolby Vision. */
  currentEDRHeadroom: number;
  /** Maximum HDR headroom supported by the connected display. */
  potentialEDRHeadroom: number;
  /** True when Apple TV is actively sending an HDR signal right now. */
  isOutputtingHDR: boolean;
  /** Whether Apple TV Settings -> Match Content is enabled (tvOS only; null when unavailable). */
  isMatchContentEnabled: boolean | null;
  /** True while tvOS is mid-HDMI mode transition (e.g. stepping down from HDR to SDR). */
  isDisplayModeSwitchInProgress: boolean;
};

type NativeTvDisplayModeModule = {
  getDisplayModeAsync: () => Promise<Partial<TvDisplayModeInfo>>;
};

const nativeModule = requireOptionalNativeModule<NativeTvDisplayModeModule>('TvDisplayMode');

const FALLBACK_SDR: TvDisplayModeInfo = {
  currentEDRHeadroom: 1.0,
  potentialEDRHeadroom: 1.0,
  isOutputtingHDR: false,
  isMatchContentEnabled: null,
  isDisplayModeSwitchInProgress: false,
};

export async function getTvDisplayModeAsync(): Promise<TvDisplayModeInfo> {
  if (!nativeModule?.getDisplayModeAsync) {
    return FALLBACK_SDR;
  }
  try {
    const raw = await nativeModule.getDisplayModeAsync();
    const currentEDRHeadroom =
      typeof raw.currentEDRHeadroom === 'number' && Number.isFinite(raw.currentEDRHeadroom)
        ? raw.currentEDRHeadroom
        : 1.0;
    const potentialEDRHeadroom =
      typeof raw.potentialEDRHeadroom === 'number' && Number.isFinite(raw.potentialEDRHeadroom)
        ? raw.potentialEDRHeadroom
        : currentEDRHeadroom;
    return {
      currentEDRHeadroom,
      potentialEDRHeadroom,
      isOutputtingHDR:
        typeof raw.isOutputtingHDR === 'boolean' ? raw.isOutputtingHDR : currentEDRHeadroom > 1.01,
      isMatchContentEnabled:
        typeof raw.isMatchContentEnabled === 'boolean' ? raw.isMatchContentEnabled : null,
      isDisplayModeSwitchInProgress: Boolean(raw.isDisplayModeSwitchInProgress),
    };
  } catch {
    return FALLBACK_SDR;
  }
}
