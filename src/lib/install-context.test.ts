import { describe, expect, it } from "vitest";
import { installContext } from "./install-context";

const ua = {
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  androidWebView:
    "Mozilla/5.0 (Linux; Android 14; SM-S918B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36",
  androidInstagram:
    "Mozilla/5.0 (Linux; Android 14; SM-S918B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Instagram 350.0.0.0",
  androidWhatsApp:
    "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 WhatsApp/2.24.25",
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1",
  iphoneWebView: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  iphoneFacebook:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0]",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  desktopChrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
};

describe("installContext", () => {
  it("treats Chrome on Android and desktop browsers as real browsers", () => {
    expect(installContext(ua.androidChrome)).toBe("browser");
    expect(installContext(ua.desktopChrome)).toBe("browser");
  });

  it("spots app built-in browsers on Android", () => {
    expect(installContext(ua.androidWebView)).toBe("android-in-app");
    expect(installContext(ua.androidInstagram)).toBe("android-in-app");
    expect(installContext(ua.androidWhatsApp)).toBe("android-in-app");
  });

  it("gives iPhone browsers the Share steps, including Chrome on iOS", () => {
    expect(installContext(ua.iphoneSafari)).toBe("ios");
    expect(installContext(ua.iphoneChrome)).toBe("ios");
  });

  it("spots app built-in browsers on iPhone", () => {
    expect(installContext(ua.iphoneWebView)).toBe("ios-in-app");
    expect(installContext(ua.iphoneFacebook)).toBe("ios-in-app");
  });

  it("recognises an iPad, which reports a Mac user agent, by touch", () => {
    expect(installContext(ua.ipad, 5)).toBe("ios");
    expect(installContext(ua.ipad, 0)).toBe("browser");
  });
});
