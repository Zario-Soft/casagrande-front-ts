import { sockLayout } from './sock-geometry';
import { paintSockPhoto, Pixels, readSockPhoto } from './sock-photo';

const WIDTH = 200, HEIGHT = 300;
const BACKGROUND = [235, 235, 232], ORANGE = [230, 130, 10], WHITE = [250, 250, 250], BLACK = [20, 20, 20];

function blank(width: number, height: number): Pixels {
    return { data: new Uint8ClampedArray(width * height * 4), width, height };
}

/**
 * A drawn side view: leg from row 40, heel sticking out at row 170, foot going down to
 * row 260, a white mark near the front of the cuff and optionally dark toes below.
 */
function drawSock({ toes = false, mirrored = false } = {}): Pixels {
    const pixels = blank(WIDTH, HEIGHT);
    const paint = (x0: number, x1: number, y: number, color: number[]) => {
        for (let x = x0; x <= x1; x++) {
            pixels.data.set([...color, 255], (y * WIDTH + (mirrored ? WIDTH - 1 - x : x)) * 4);
        }
    };

    for (let y = 0; y < HEIGHT; y++) paint(0, WIDTH - 1, y, BACKGROUND);
    for (let y = 40; y <= 260; y++) {
        let left = 80, right = 130;
        if (y > 130 && y <= 170) left = 80 - (y - 130);
        if (y > 170) left = 40 + (y - 170) / 2;
        if (y > 170) right = 130 + (y - 170) / 5;
        paint(Math.round(left), Math.round(right), y, ORANGE);
    }
    for (let y = 50; y < 60; y++) paint(110, 122, y, WHITE);
    for (let y = 0; y < 40; y++) paint(85, 125, y, BLACK);
    if (toes) for (let y = 261; y < 290; y++) paint(95, 140, y, BLACK);

    return pixels;
}

const colorAt = (texture: Pixels, u: number, v: number) => {
    const x = Math.floor(u * texture.width), y = Math.floor((1 - v) * texture.height);
    return Array.from(texture.data.slice((y * texture.width + x) * 4, (y * texture.width + x) * 4 + 4));
};

describe('sock from a photo', () => {
    it('finds the sock, without the leg above it, and the heel', () => {
        const photo = readSockPhoto(drawSock())!;

        expect(photo.top).toBe(40);
        expect(photo.bottom).toBe(260);
        expect(photo.heelSide).toBe('left');
        expect(photo.heel).toBeGreaterThan(160);
        expect(photo.heel).toBeLessThan(180);
        expect(photo.openToe).toBe(false);
    });

    it('starts below a slanted cuff, where the mannequin no longer shows', () => {
        const pixels = drawSock();
        // the right half of the first rows of the cuff is still mannequin
        for (let y = 40; y < 46; y++) {
            for (let x = 95; x < 128; x++) pixels.data.set([...BLACK, 255], (y * WIDTH + x) * 4);
        }

        // the mannequin ends at row 46, and a small margin is left below it
        expect(readSockPhoto(pixels)!.top).toBe(48);
    });

    it('notices the toes out and which way the foot points', () => {
        const photo = readSockPhoto(drawSock({ toes: true, mirrored: true }))!;

        expect(photo.openToe).toBe(true);
        expect(photo.heelSide).toBe('right');
    });

    it('rejects a photo without a sock', () => {
        const empty = blank(WIDTH, HEIGHT);
        empty.data.fill(240);

        expect(readSockPhoto(empty)).toBeNull();
    });

    it('wraps the photo on both sides with the mark readable', () => {
        const texture = blank(128, 200);
        paintSockPhoto(texture, readSockPhoto(drawSock())!, 'medium', false);

        const { cuffStart } = sockLayout('medium');
        const v = 1 - (55 - 40) / (170 - 40) * (1 - sockLayout('medium').heel);
        expect(v).toBeGreaterThan(sockLayout('medium').ankle);
        expect(cuffStart).toBeLessThan(1);

        // each side is a copy of the photo: the mark is near the front (0.5) of the outer side,
        // and on the right of the inner one too, which there is near the back (1)
        const marked = (from: number, to: number) => Array.from({ length: 64 }, (_, i) => from + (to - from) * i / 64)
            .filter(u => colorAt(texture, u, v)[2] > 200);
        const outer = marked(0, 0.5), inner = marked(0.5, 1);

        expect(outer.length).toBeGreaterThan(0);
        expect(Math.min(...outer)).toBeGreaterThan(0.25);
        expect(inner.length).toBeGreaterThan(0);
        expect(Math.min(...inner)).toBeGreaterThan(0.75);
        expect(colorAt(texture, 0.25, 0.02)).toEqual([...ORANGE, 255]);
    });

    it('leaves a hole for the toes', () => {
        const texture = blank(64, 200);
        paintSockPhoto(texture, readSockPhoto(drawSock({ toes: true }))!, 'medium', true);

        expect(colorAt(texture, 0.25, 0.02)[3]).toBe(0);
        expect(colorAt(texture, 0.25, sockLayout('medium').heel)[3]).toBe(255);
    });
});
