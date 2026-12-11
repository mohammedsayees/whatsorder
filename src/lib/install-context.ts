// Where the "install this app" card is running, from the user agent alone, so
// it can give steps that actually work there. Pure: unit-tested.

export type InstallContext =
  /** iPhone/iPad Safari: Share -> Add to Home Screen. */
  | "ios"
  /** An app's built-in browser on iPhone (WhatsApp, Instagram...): open in Safari first. */
  | "ios-in-app"
  /** An app's built-in browser on Android: open in Chrome first. */
  | "android-in-app"
  /** Chrome, Edge, Samsung Internet, desktop browsers: prompt or menu steps. */
  | "browser";

// Tokens apps put in their built-in browser's user agent.
const IN_APP_TOKENS = /WhatsApp|FBAN|FBAV|FB_IAB|FBIOS|Instagram|Snapchat|musical_ly|TikTok|BytedanceWebview|Line\/|Twitter|LinkedInApp|GSA\//i;

export function installContext(userAgent: string, maxTouchPoints = 0): InstallContext {
  // iPadOS reports a Mac UA; the touch check catches it.
  const ios = /iphone|ipad|ipod/i.test(userAgent) || (userAgent.includes("Mac") && maxTouchPoints > 1);
  if (ios) {
    // Safari, and Chrome/Edge/Firefox on iOS (CriOS/EdgiOS/FxiOS), can all add
    // to the home screen. A bare WKWebView has no "Safari/" token.
    const browser = /CriOS|EdgiOS|FxiOS/.test(userAgent) || / Safari\//.test(userAgent);
    return IN_APP_TOKENS.test(userAgent) || !browser ? "ios-in-app" : "ios";
  }
  const android = /Android/i.test(userAgent);
  // Android WebViews carry "; wv)"; known apps add their own token.
  if (android && (/; wv\)/.test(userAgent) || IN_APP_TOKENS.test(userAgent))) return "android-in-app";
  return "browser";
}
