/** Shares the picture on phones that support it, otherwise downloads it. */
export async function savePicture(canvas: HTMLCanvasElement) {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) return;

    const file = new File([blob], 'minha-meia.jpg', { type: blob.type });
    const nav = navigator as Navigator & { canShare?: (data: { files: File[] }) => boolean };

    if (nav.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file] } as ShareData);
            return;
        } catch (e: any) {
            if (e?.name === 'AbortError') return;
        }
    }

    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

/** Draws a source covering the whole canvas, cropping the excess (like CSS `object-fit: cover`). */
export function drawCover(
    context: CanvasRenderingContext2D,
    source: CanvasImageSource,
    sourceWidth: number, sourceHeight: number,
    width: number, height: number
) {
    if (!sourceWidth || !sourceHeight) return;

    const scale = Math.max(width / sourceWidth, height / sourceHeight);
    const w = sourceWidth * scale, h = sourceHeight * scale;

    context.drawImage(source, (width - w) / 2, (height - h) / 2, w, h);
}
