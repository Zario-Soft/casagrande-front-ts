import { sockLayout, SockLength } from './sock-geometry';

/**
 * Turns a photo of a ready sock into the whole sock model. The photo must show it from
 * the side, leg up and toes down, on a plain background (a mannequin foot is fine).
 */

export interface Pixels {
    data: Uint8ClampedArray,
    width: number,
    height: number,
}

export interface SockPhoto {
    pixels: Pixels,
    /** first and last sock pixel of each row, only meaningful from `top` to `bottom` */
    left: Float32Array,
    right: Float32Array,
    top: number,
    bottom: number,
    /** row where the heel sticks out the most */
    heel: number,
    heelSide: 'left' | 'right',
    /** something (the toes) shows below the sock */
    openToe: boolean,
    color: [number, number, number],
    /** brightness fix across the sock, which removes the shadows of the photo */
    light: Float32Array,
}

const BACKGROUND_DISTANCE = 40;
/** Cut off the photo edges, where it blends into the background. */
const INSET = 0.04;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
const blue = (r: number, g: number, b: number) => -0.169 * r - 0.331 * g + 0.5 * b;
const red = (r: number, g: number, b: number) => 0.5 * r - 0.419 * g - 0.081 * b;

function median(values: number[]): number {
    const sorted = values.slice().sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function backgroundColor({ data, width, height }: Pixels): number[] {
    const border: number[][] = [[], [], []];
    const add = (x: number, y: number) => {
        for (let c = 0; c < 3; c++) border[c].push(data[(y * width + x) * 4 + c]);
    };

    for (let x = 0; x < width; x += 4) { add(x, 0); add(x, height - 1); }
    for (let y = 0; y < height; y += 4) { add(0, y); add(width - 1, y); }

    return border.map(median);
}

/** 1 for the pixels which are clearly not the background. */
function foregroundMask(pixels: Pixels): Uint8Array {
    const { data, width, height } = pixels;
    const [r, g, b] = backgroundColor(pixels);
    const mask = new Uint8Array(width * height);

    for (let i = 0; i < mask.length; i++) {
        const distance = Math.hypot(data[i * 4] - r, data[i * 4 + 1] - g, data[i * 4 + 2] - b);
        mask[i] = distance > BACKGROUND_DISTANCE ? 1 : 0;
    }

    return mask;
}

/** The most common color of the foreground: the sock is the biggest thing in the photo. */
function mainColor({ data }: Pixels, foreground: Uint8Array): [number, number, number] {
    const bins = new Map<number, number[]>();

    for (let i = 0; i < foreground.length; i++) {
        if (!foreground[i]) continue;

        const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
        const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
        const bin = bins.get(key) ?? [0, 0, 0, 0];
        bin[0] += r; bin[1] += g; bin[2] += b; bin[3]++;
        bins.set(key, bin);
    }

    let best = [0, 0, 0, 1];
    bins.forEach(bin => { if (bin[3] > best[3]) best = bin; });

    return [best[0] / best[3], best[1] / best[3], best[2] / best[3]];
}

/** Biggest connected group of pixels with about the sock color. */
function sockMask({ data, width, height }: Pixels, foreground: Uint8Array, color: number[]): Uint8Array {
    const [y0, b0, r0] = [luma, blue, red].map(f => f(color[0], color[1], color[2]));
    const similar = new Uint8Array(width * height);

    for (let i = 0; i < similar.length; i++) {
        if (!foreground[i]) continue;

        const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
        // shadows change the lightness much more than the hue
        similar[i] = Math.abs(luma(r, g, b) - y0) < 80 && Math.abs(blue(r, g, b) - b0) < 30 && Math.abs(red(r, g, b) - r0) < 30 ? 1 : 0;
    }

    const labels = new Int32Array(width * height);
    const stack = new Int32Array(width * height);
    let best = 0, bestSize = 0, label = 0, waiting = 0;

    const visit = (i: number) => {
        if (similar[i] && !labels[i]) {
            labels[i] = label;
            stack[waiting++] = i;
        }
    };

    for (let start = 0; start < similar.length; start++) {
        if (!similar[start] || labels[start]) continue;

        label++;
        let size = 0;
        visit(start);

        while (waiting) {
            const i = stack[--waiting];
            const x = i % width;
            size++;

            if (x > 0) visit(i - 1);
            if (x < width - 1) visit(i + 1);
            if (i >= width) visit(i - width);
            if (i < similar.length - width) visit(i + width);
        }

        if (size > bestSize) { best = label; bestSize = size; }
    }

    return similar.map((_, i) => best && labels[i] === best ? 1 : 0);
}

function smooth(values: Float32Array, from: number, to: number, radius: number): Float32Array {
    const result = values.slice();
    for (let y = from; y <= to; y++) {
        result[y] = median(Array.from(values.subarray(Math.max(from, y - radius), Math.min(to, y + radius) + 1)));
    }
    return result;
}

/**
 * Removes inward notches up to `radius` rows from an edge: a logo which reaches the side of
 * the sock would otherwise move the edge. `sign` is 1 for the right edge, -1 for the left one.
 */
function fillNotches(edge: Float32Array, from: number, to: number, radius: number, sign: number): Float32Array {
    const spread = (values: Float32Array, pick: (...n: number[]) => number) => {
        const result = values.slice();
        for (let y = from; y <= to; y++) {
            result[y] = pick(...Array.from(values.subarray(Math.max(from, y - radius), Math.min(to, y + radius) + 1)));
        }
        return result;
    };

    const [grow, shrink] = sign > 0 ? [Math.max, Math.min] : [Math.min, Math.max];
    return spread(spread(edge, grow), shrink);
}

const LIGHT_STEPS = 32;

/** For each position across the sock, how much to brighten it to be even with the rest. */
function evenLight({ data, width }: Pixels, left: Float32Array, right: Float32Array, top: number, bottom: number, color: number[]): Float32Array {
    const [cb, cr] = [blue(color[0], color[1], color[2]), red(color[0], color[1], color[2])];

    const profile = Array.from({ length: LIGHT_STEPS }, (_, step) => {
        const values: number[] = [];
        for (let y = top; y <= bottom; y += 3) {
            const x = Math.round(lerp(left[y], right[y], lerp(INSET, 1 - INSET, step / (LIGHT_STEPS - 1))));
            const i = (y * width + x) * 4;
            const r = data[i], g = data[i + 1], b = data[i + 2];
            // only the sock color, not the prints
            if (Math.abs(blue(r, g, b) - cb) < 30 && Math.abs(red(r, g, b) - cr) < 30) values.push(luma(r, g, b));
        }
        return median(values);
    });

    const reference = median(profile);
    return Float32Array.from(profile, value => value ? Math.min(1.35, Math.max(0.8, reference / value)) : 1);
}

/** Returns `null` when there is no sock seen from the side in the photo. */
export function readSockPhoto(pixels: Pixels): SockPhoto | null {
    const { data, width, height } = pixels;
    const foreground = foregroundMask(pixels);
    const color = mainColor(pixels, foreground);
    const mask = sockMask(pixels, foreground, color);

    let left = new Float32Array(height).fill(-1);
    let right = new Float32Array(height).fill(-1);
    let first = -1, last = -1;

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (!mask[y * width + x]) continue;
            if (left[y] < 0) left[y] = x;
            right[y] = x;
        }
        if (left[y] >= 0) {
            if (first < 0) first = y;
            last = y;
        }
    }

    if (first < 0 || last - first < height * 0.2) return null;

    const widthAt = (y: number) => left[y] < 0 ? 0 : right[y] - left[y] + 1;
    const legRows: number[] = [];
    for (let y = first; y < first + (last - first) / 3; y++) legRows.push(widthAt(y));
    const legWidth = median(legRows);

    let top = first, bottom = last;
    while (top < bottom && widthAt(top) < legWidth * 0.5) top++;
    while (bottom > top && widthAt(bottom) < legWidth * 0.45) bottom--;

    // a slanted cuff: skip the first rows which are not full width yet, or where something
    // else (the mannequin) shows between their sides
    const filled = (y: number) => {
        let count = 0;
        for (let x = left[y]; x <= right[y]; x++) count += mask[y * width + x];
        return count / widthAt(y);
    };
    const lowestTop = Math.round(top + (bottom - top) * 0.08);
    const fullWidth = widthAt(lowestTop) * 0.93;
    const cuffStart = top;
    while (top < lowestTop && (widthAt(top) < fullWidth || filled(top) < 0.985)) top++;
    // and the blurred line where a slanted cuff meets the mannequin
    if (top > cuffStart) top += Math.round((bottom - top) * 0.01);

    const size = bottom - top;
    if (size < height * 0.2) return null;

    const radius = Math.max(1, Math.round(size * 0.008));
    const notch = Math.round(size * 0.04);
    left = fillNotches(left, top, bottom, notch, -1);
    right = fillNotches(right, top, bottom, notch, 1);
    left = smooth(left, top, bottom, radius);
    right = smooth(right, top, bottom, radius);

    // the heel is where one side goes out and comes back, the toes only go out
    const legEnd = Math.round(top + size * 0.25);
    const heelOn = (side: 'left' | 'right') => {
        const edge = side === 'left' ? left : right;
        const sign = side === 'left' ? -1 : 1;
        const leg = median(Array.from(edge.subarray(top, legEnd)));
        const out = (y: number) => sign * (edge[y] - leg);
        const end = out(Math.round(bottom - size * 0.03));

        let score = 0;
        const scores: number[] = [];
        for (let y = legEnd; y < top + size * 0.85; y++) {
            scores[y] = Math.min(out(y), out(y) - end);
            score = Math.max(score, scores[y]);
        }

        const rows = scores.map((s, y) => s >= score * 0.97 ? y : -1).filter(y => y >= 0);
        return { side, score, row: median(rows) };
    };

    const [a, b] = [heelOn('left'), heelOn('right')];
    const heel = a.score >= b.score ? a : b;
    if (heel.score < legWidth * 0.12) return null;

    // toes showing: something dark right below the sock
    let dark = 0, total = 0;
    const from = Math.max(0, Math.round(left[bottom] - legWidth * 0.3));
    const to = Math.min(width - 1, Math.round(right[bottom] + legWidth * 0.3));
    for (let y = bottom + 1; y < Math.min(height, bottom + size * 0.08); y++) {
        for (let x = from; x <= to; x++) {
            const i = y * width + x;
            total++;
            if (foreground[i] && !mask[i] && luma(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) < 90) dark++;
        }
    }

    return {
        pixels, left, right, top, bottom,
        heel: heel.row,
        heelSide: heel.side,
        openToe: total > 0 && dark / total > 0.04,
        color,
        light: evenLight(pixels, left, right, top, bottom, color),
    };
}

const HEM = 0.022;
/** Height, above the ankle, over which the two ways of wrapping are blended. */
const BLEND = 0.07;

/** Color of the photo at `t` (0 to 1) across the sock, on one row. */
function sample(photo: SockPhoto, row: number, t: number, result: number[]) {
    const { data, width } = photo.pixels;
    const column = lerp(photo.left[row], photo.right[row], lerp(INSET, 1 - INSET, t));
    const before = Math.floor(column), after = Math.min(width - 1, before + 1);
    const a = (row * width + before) * 4, b = (row * width + after) * 4;
    const light = photo.light[Math.round(t * (LIGHT_STEPS - 1))];

    for (let c = 0; c < 3; c++) {
        result[c] = lerp(data[a + c], data[b + c], column - before) * light;
    }
}

/**
 * Fills the flat sock (same layout as `paintSock`) from the photo. Each row of the photo
 * is wrapped around one ring of the sock, so both sides look like the photo.
 */
export function paintSockPhoto(target: Pixels, photo: SockPhoto, length: SockLength, openToe: boolean) {
    const layout = sockLayout(length);
    const { data, width, height } = target;
    const onFootColor = [0, 0, 0], onLegColor = [0, 0, 0];
    const end = openToe ? layout.toeEnd : 0;
    const hem = photo.color.map(c => Math.round(lerp(c, 255, 0.6)));

    for (let y = 0; y < height; y++) {
        const v = 1 - (y + 0.5) / height;
        const row = Math.round(v >= layout.heel
            ? lerp(photo.heel, photo.top, (v - layout.heel) / (1 - layout.heel))
            : lerp(photo.bottom, photo.heel, Math.max(0, v - end) / (layout.heel - end)));

        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;

            if (v < end) {
                data[i + 3] = 0;
                continue;
            }

            if (openToe && v < end + HEM) {
                data.set([hem[0], hem[1], hem[2], 255], i);
                continue;
            }

            const u = (x + 0.5) / width;
            // 0 at the sole and back of the leg, 1 at the top of the foot and front. Between a
            // true side view and an even wrap, which would stretch the photo's edges less
            const side = (Math.cos((u - 0.5) * 2 * Math.PI) + 1) / 2;
            const around = 1 - Math.abs(2 * u - 1);
            const across = (side + around) / 2;

            // on the leg each side must read correctly (logos), on the foot the shape matters
            const onFoot = photo.heelSide === 'left' ? across : 1 - across;
            const onLeg = u < 0.5 ? across : 1 - across;
            const leg = Math.min(1, Math.max(0, (v - layout.ankle) / BLEND));

            sample(photo, row, onLeg, onLegColor);
            sample(photo, row, onFoot, onFootColor);
            for (let c = 0; c < 3; c++) {
                data[i + c] = lerp(onFootColor[c], onLegColor[c], leg);
            }
            data[i + 3] = 255;
        }
    }
}
