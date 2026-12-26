/** Register the hand-written service worker (built from src/sw.ts to /sw.js by vite.config.ts). */
export function registerSw(): void {
  if ('serviceWorker' in navigator && !import.meta.env.DEV) void navigator.serviceWorker.register('/sw.js');
}
