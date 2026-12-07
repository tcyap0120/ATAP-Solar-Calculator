/**
 * Turning a DOM node into an image and getting it to a customer.
 *
 * Kept separate from any one page because "render it, then send it to WhatsApp" is the same job
 * everywhere: phones want a real file in the share sheet, desktops want it on the clipboard.
 */
import html2canvas from 'html2canvas';

/**
 * Render a FIXED-WIDTH element to a canvas.
 *
 * The element must not depend on viewport media queries — it is cloned offscreen and captured at
 * its own intrinsic size, with no windowWidth simulation. That is deliberate: simulating a window
 * width means html2canvas lays the clone out in an iframe of that width, and any size measured in
 * this document no longer matches what gets painted. A poster built at a fixed px width sidesteps
 * the whole problem, so the capture is identical on a phone and a desktop.
 */
export const captureFixedWidthElement = async (
  el: HTMLElement,
  backgroundColor = '#ffffff'
): Promise<HTMLCanvasElement> => {
  const clone = el.cloneNode(true) as HTMLElement;
  Object.assign(clone.style, {
    position: 'fixed',
    left: '-99999px',
    top: '0px',
    // The preview scales the poster down with a transform; the capture must not inherit that.
    transform: 'none',
    transformOrigin: 'top left',
    margin: '0',
    zIndex: '-1',
    pointerEvents: 'none',
  });

  document.body.appendChild(clone);

  // Let the browser lay the clone out and finish decoding any <img> inside it.
  await new Promise(r => requestAnimationFrame(r));
  await new Promise(r => requestAnimationFrame(r));
  await Promise.all(
    Array.from(clone.querySelectorAll('img')).map(img =>
      img.complete
        ? Promise.resolve()
        : new Promise<void>(res => {
            img.onload = () => res();
            img.onerror = () => res();
          })
    )
  );

  // Measured here, but the element is fixed-width with no media queries, so this is also its size
  // inside html2canvas's iframe.
  const w = clone.offsetWidth;
  const h = clone.offsetHeight;

  try {
    return await html2canvas(clone, {
      scale: 2,
      backgroundColor,
      useCORS: true,
      allowTaint: true,
      logging: false,
      imageTimeout: 15000,
      // NO width/height. Those would override the bounds html2canvas measures inside its own
      // iframe, which is the only measurement guaranteed to match what gets painted.
      //
      // windowWidth/windowHeight only size that iframe. They are set from the element so the
      // viewport is always big enough to hold it — otherwise a phone would render this 1600px
      // poster into a 390px-wide iframe. Harmless here precisely because the poster has no
      // responsive rules for a different viewport width to change.
      windowWidth: w + 200,
      windowHeight: h + 200,
    });
  } finally {
    document.body.removeChild(clone);
  }
};

export const canvasToBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>(resolve => canvas.toBlob(b => resolve(b), type, quality));

/** Encode the canvas once as a JPEG File, so share and save can reuse it without re-encoding. */
export const canvasToFile = async (canvas: HTMLCanvasElement, fileName: string): Promise<File> => {
  const blob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
  if (!blob) throw new Error('Canvas could not be encoded');
  return new File([blob], fileName, { type: 'image/jpeg' });
};

/**
 * Save a blob as a file. Uses an object URL rather than a data URL: mobile browsers ignore the
 * download attribute on multi-megabyte data URLs, and the link must be in the DOM for Firefox.
 */
export const downloadBlob = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

export const downloadCanvas = async (canvas: HTMLCanvasElement, fileName: string) => {
  downloadBlob(await canvasToFile(canvas, fileName), fileName);
};

/** Phones and tablets, where saving goes through the share sheet / long-press, not a file download. */
export const isTouchDevice = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

/**
 * Hand a file to the OS share sheet.
 *   blocked     — the browser refused because the tap that started this has expired (rendering
 *                 took too long). Call again from a fresh tap and it will work.
 *   unsupported — this browser cannot share files at all.
 */
export type ShareFileResult = 'shared' | 'dismissed' | 'blocked' | 'unsupported';

export const shareFile = async (
  file: File,
  opts: { title?: string; text?: string } = {}
): Promise<ShareFileResult> => {
  const nav = navigator as any;
  if (!nav.share || !nav.canShare || !nav.canShare({ files: [file] })) return 'unsupported';
  try {
    await nav.share({ files: [file], title: opts.title, text: opts.text });
    return 'shared';
  } catch (err: any) {
    if (err?.name === 'AbortError') return 'dismissed';
    // NotAllowedError (user activation expired) or anything else: retrying from a tap fixes it.
    return 'blocked';
  }
};

/** Copy an image to the clipboard (desktop → paste into WhatsApp Web). */
export const copyImage = async (canvas: HTMLCanvasElement): Promise<boolean> => {
  try {
    const nav = navigator as any;
    if (!nav.clipboard?.write || typeof ClipboardItem === 'undefined') return false;
    const png = await canvasToBlob(canvas, 'image/png');
    if (!png) return false;
    await nav.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    return true;
  } catch {
    return false;
  }
};
