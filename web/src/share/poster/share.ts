// Sharing: the plain text, the networks' compose pages and what the browser can do with a file.
// Nothing is posted for the person; each network opens its own compose page in a new tab.

export interface Network {
  id: "x" | "linkedin" | "bluesky" | "threads";
  label: string;
  href(text: string, url: string): string;
}

const q = encodeURIComponent;

export const NETWORKS: Network[] = [
  { id: "x", label: "X", href: (t, u) => `https://x.com/intent/post?text=${q(t)}&url=${q(u)}` },
  { id: "linkedin", label: "LinkedIn", href: (_t, u) => `https://www.linkedin.com/sharing/share-offsite/?url=${q(u)}` },
  { id: "bluesky", label: "Bluesky", href: (t, u) => `https://bsky.app/intent/compose?text=${q(`${t} ${u}`)}` },
  { id: "threads", label: "Threads", href: (t, u) => `https://www.threads.net/intent/post?text=${q(`${t} ${u}`)}` },
];

/** Whether this browser can share a PNG file through the system share sheet. */
export function canShareFiles(): boolean {
  try {
    return typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [new File([], "x.png", { type: "image/png" })] });
  } catch {
    return false;
  }
}

/** Whether this browser can put an image on the clipboard. */
export const canCopyImage = (): boolean => typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function";

/**
 * Whether "Save" should open the share sheet with only the image. On a phone the sheet is the only way a website can
 * reach the photo library ("Save Image" on iOS, the gallery apps on Android); a download goes to Files instead.
 */
export const saveViaSheet = (): boolean => canShareFiles() && window.matchMedia("(pointer: coarse)").matches;

/** iPhone and iPad, including an iPad that reports itself as a Mac. */
export const isApplePhoneOrTablet = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function download(blob: Blob, name: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
