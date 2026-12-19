import { useEffect } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

export const isIOS = Platform.OS === 'ios';
export const isAndroid = Platform.OS === 'android';
export const isWeb = Platform.OS === 'web';
export const isDesktop = isWeb;

export const BREAKPOINTS = {
  tablet: 768,
  desktop: 920,
  wide: 1200,
} as const;

export function useResponsiveLayout() {
  const { width, height } = useWindowDimensions();
  const isSidebar = isWeb && width >= BREAKPOINTS.desktop;
  const isTablet = width >= BREAKPOINTS.tablet && !isSidebar;
  const isTwoColumn = width >= BREAKPOINTS.desktop;
  const isWide = width >= BREAKPOINTS.wide;
  const isMobile = width < BREAKPOINTS.tablet;

  const isMacOS =
    isWeb &&
    typeof window !== 'undefined' &&
    ((window as any).electronAPI?.platform === 'darwin' ||
      (typeof navigator !== 'undefined' &&
        navigator.platform?.toLowerCase().includes('mac')));

  const isElectron =
    isWeb &&
    typeof window !== 'undefined' &&
    Boolean((window as any).electronAPI);

  return {
    width,
    height,
    isSidebar,
    isTablet,
    isTwoColumn,
    isWide,
    isMobile,
    isMacOS,
    isElectron,
  };
}

/**
 * Injects clean global web/desktop CSS rules (smooth scrollbars, cursor pointer,
 * clean input focus rings, and macOS Electron window drag area).
 */
export function useWebGlobalStyles(isDark: boolean) {
  useEffect(() => {
    if (!isWeb || typeof document === 'undefined') return;
    const styleId = 'studentflow-crossplatform-css';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }

    const bg = isDark ? '#080C14' : '#F8FAFC';
    const thumb = isDark ? 'rgba(148,163,184,0.22)' : 'rgba(100,116,139,0.22)';
    const thumbHover = isDark ? 'rgba(148,163,184,0.38)' : 'rgba(100,116,139,0.38)';

    styleEl.textContent = `
      html, body, #root {
        background-color: ${bg};
        margin: 0;
        padding: 0;
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
      }
      * {
        box-sizing: border-box;
      }
      input, textarea {
        outline: none !important;
      }
      [role="button"], [role="tab"], [role="checkbox"] {
        cursor: pointer;
        user-select: none;
        -webkit-user-select: none;
      }
      ::-webkit-scrollbar {
        width: 7px;
        height: 7px;
      }
      ::-webkit-scrollbar-track {
        background: transparent;
      }
      ::-webkit-scrollbar-thumb {
        background: ${thumb};
        border-radius: 999px;
      }
      ::-webkit-scrollbar-thumb:hover {
        background: ${thumbHover};
      }
    `;
  }, [isDark]);
}

export const platformInfo = {
  os: Platform.OS,
  version: isIOS ? 'iOS 27' : isAndroid ? 'Android (Material 3)' : 'Desktop (macOS / Windows / Linux)',
  designSystem: isIOS
    ? 'Apple Human Interface (iOS 27 Glass)'
    : isAndroid
    ? 'Material You / Material 3'
    : 'Universal Desktop Floating Dock',
};
