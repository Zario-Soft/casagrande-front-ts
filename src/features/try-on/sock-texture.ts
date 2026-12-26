import { sockLayout, SockLength } from './sock-geometry';
import { paintSockPhoto, SockPhoto } from './sock-photo';

export type SockPattern = 'plain' | 'stripes' | 'dots';
export type ImagePlacement = 'front' | 'sides' | 'cover';

export interface SockDesign {
    baseColor: string,
    accentColor: string,
    pattern: SockPattern,
    image?: HTMLImageElement,
    placement: ImagePlacement,
    removeWhite: boolean,
    /** a photo of a ready sock, used instead of everything above */
    photo?: SockPhoto,
    openToe?: boolean,
}

export const defaultDesign: SockDesign = {
    baseColor: '#f4f1ea',
    accentColor: '#1d3f72',
    pattern: 'stripes',
    placement: 'front',
    removeWhite: false,
};

const TEXTURE_WIDTH = 768;

/** Copy of the image where (almost) white pixels are transparent. */
function withoutWhite(image: HTMLImageElement): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;

    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);

    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const data = pixels.data;
    for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 235 && data[i + 1] > 235 && data[i + 2] > 235) data[i + 3] = 0;
    }
    context.putImageData(pixels, 0, 0);

    return canvas;
}

/** Draws the image centered at (x, y), as big as fits in the box (or covering it). */
function drawFitted(
    context: CanvasRenderingContext2D,
    source: HTMLImageElement | HTMLCanvasElement,
    x: number, y: number, width: number, height: number,
    cover = false
) {
    const sourceWidth = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
    const sourceHeight = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
    if (!sourceWidth || !sourceHeight) return;

    const scale = (cover ? Math.max : Math.min)(width / sourceWidth, height / sourceHeight);
    const w = sourceWidth * scale, h = sourceHeight * scale;

    context.drawImage(source, x - w / 2, y - h / 2, w, h);
}

/** Paints the flat sock: left to right goes around it, bottom to top goes from the toes to the cuff. */
export function paintSock(canvas: HTMLCanvasElement, design: SockDesign, length: SockLength) {
    const layout = sockLayout(length);
    const width = TEXTURE_WIDTH;
    const height = Math.round(TEXTURE_WIDTH * layout.aspect);
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext('2d');
    if (!context) return;

    if (design.photo) {
        const pixels = context.createImageData(width, height);
        paintSockPhoto(pixels, design.photo, length, !!design.openToe);
        context.putImageData(pixels, 0, 0);
        return;
    }

    const y = (v: number) => (1 - v) * height;
    const image = design.image && design.removeWhite ? withoutWhite(design.image) : design.image;

    context.fillStyle = design.baseColor;
    context.fillRect(0, 0, width, height);

    if (image && design.placement === 'cover') {
        drawFitted(context, image, width / 2, height / 2, width, height, true);
        return;
    }

    context.fillStyle = design.accentColor;

    if (design.pattern === 'stripes') {
        for (let i = 0; i < 3; i++) {
            context.fillRect(0, y(layout.cuffStart) + 36 + i * 52, width, 24);
        }
    } else if (design.pattern === 'dots') {
        const step = width / 8;
        for (let row = 0; row * step < height; row++) {
            for (let column = 0; column <= 8; column++) {
                context.beginPath();
                context.arc(column * step + (row % 2) * step / 2, row * step, 14, 0, 2 * Math.PI);
                context.fill();
            }
        }
    }

    // toe, heel (on the seam, so half on each side) and cuff
    context.fillRect(0, y(layout.toeEnd), width, height - y(layout.toeEnd));

    const heelHeight = (y(layout.heel - 0.11) - y(layout.heel + 0.11)) / 2;
    for (const x of [0, width]) {
        context.beginPath();
        context.ellipse(x, y(layout.heel), width * 0.23, heelHeight, 0, 0, 2 * Math.PI);
        context.fill();
    }

    context.fillRect(0, 0, width, y(layout.cuffStart));
    context.fillStyle = 'rgba(0, 0, 0, 0.16)';
    for (let x = 0; x < width; x += 16) {
        context.fillRect(x, 0, 6, y(layout.cuffStart));
    }

    if (!image) return;

    // on the leg, or on top of the foot when there is almost no leg
    const center = length === 'short' ? layout.instep : (layout.ankle + layout.cuffStart) / 2;
    const size = width * (length === 'short' ? 0.26 : 0.34);
    const columns = design.placement === 'sides' ? [0.25, 0.75] : [0.5];

    for (const u of columns) {
        drawFitted(context, image, u * width, y(center), size, size);
    }
}
