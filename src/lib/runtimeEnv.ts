/**
 * Client-side runtime environment helpers.
 * Uses Vite's compile-time `import.meta.env.DEV` flag so production builds
 * completely tree-shake and strip dev-only Quick Sign-In UI and test credentials
 * out of public browser bundles.
 */
export function isDevQuickToolsEnabled(): boolean {
  if (!import.meta.env.DEV) {
    return false;
  }
  if (typeof window === "undefined") {
    return true;
  }
  const host = window.location.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "[::1]" ||
    host.endsWith(".local") ||
    /^ais-dev-[a-z0-9-]+\.run\.app$/i.test(host)
  ) {
    return true;
  }
  return false;
}

export function isProductionRuntime(): boolean {
  return !isDevQuickToolsEnabled();
}

/**
 * Generates a cryptographically strong password using Web Crypto API
 * for Admin user provisioning and password resets.
 */
export function generateStrongPassword(length = 12): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%&*?";
  const all = upper + lower + digits + symbols;

  const targetLen = Math.max(8, length);
  const bytes = new Uint8Array(targetLen);
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < targetLen; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  // Guarantee at least one character from each character class
  const chars = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    digits[bytes[2] % digits.length],
    symbols[bytes[3] % symbols.length],
  ];

  for (let i = 4; i < targetLen; i++) {
    chars.push(all[bytes[i] % all.length]);
  }

  // Fisher-Yates shuffle using crypto random bytes
  const shuffleBytes = new Uint8Array(chars.length);
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(shuffleBytes);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = shuffleBytes[i] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join("");
}
