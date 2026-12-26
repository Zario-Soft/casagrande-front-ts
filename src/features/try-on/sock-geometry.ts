/**
 * Builds the sock as plain arrays, in the coordinate frame of the foot tracking network:
 * X = side (right foot, + is the outer side), Y = towards the toes, Z = up the leg.
 * One unit is a bit more than one foot length.
 */

export type SockLength = 'short' | 'medium' | 'long';

export interface MeshData {
    positions: Float32Array,
    uvs: Float32Array,
    indices: Uint16Array,
}

/** An elliptical cross section. `tilt` goes from 0 (around the foot) to 90 degrees (around the leg). */
interface Ring {
    x: number, y: number, z: number,
    halfWidth: number, halfDepth: number,
    tilt: number,
}

const SEGMENTS_AROUND = 48;
const STEPS_PER_RING = 4;
const CENTER_X = 0.025;

const ring = (y: number, z: number, halfWidth: number, halfDepth: number, tilt: number): Ring =>
    ({ x: CENTER_X, y, z, halfWidth, halfDepth, tilt });

// from the tip of the toes up to the top of a long sock
const RINGS: Ring[] = [
    ring(0.520, -0.165, 0.008, 0.006, 0),
    ring(0.505, -0.165, 0.070, 0.030, 0),
    ring(0.470, -0.160, 0.115, 0.047, 0),
    ring(0.400, -0.153, 0.155, 0.064, 0),
    ring(0.280, -0.140, 0.177, 0.090, 0),
    ring(0.150, -0.118, 0.165, 0.115, 0),
    ring(0.040, -0.095, 0.152, 0.140, 5),
    ring(-0.130, -0.070, 0.150, 0.190, 20),
    ring(-0.315, -0.020, 0.150, 0.260, 41),   // heel
    ring(-0.300, 0.120, 0.146, 0.190, 70),
    ring(-0.280, 0.250, 0.142, 0.170, 90),    // ankle
    ring(-0.285, 0.400, 0.134, 0.148, 90),    // top of a short sock
    ring(-0.290, 0.600, 0.148, 0.160, 90),
    ring(-0.295, 0.850, 0.171, 0.183, 90),    // top of a medium sock
    ring(-0.300, 1.150, 0.188, 0.200, 90),    // top of a long sock
];

const TOP_RING: Record<SockLength, number> = { short: 11, medium: 13, long: 14 };
const TOE_RING = 3;
const HEEL_RING = 8;
const ANKLE_RING = 10;

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
}

function smoothRings(rings: Ring[]): Ring[] {
    const at = (i: number) => rings[Math.max(0, Math.min(rings.length - 1, i))];
    const result: Ring[] = [];

    for (let i = 0; i < rings.length - 1; i++) {
        for (let step = 0; step < STEPS_PER_RING; step++) {
            const t = step / STEPS_PER_RING;
            const value = (key: keyof Ring) => catmullRom(at(i - 1)[key], at(i)[key], at(i + 1)[key], at(i + 2)[key], t);

            result.push({
                x: value('x'), y: value('y'), z: value('z'),
                halfWidth: Math.max(0.004, value('halfWidth')),
                halfDepth: Math.max(0.004, value('halfDepth')),
                tilt: value('tilt'),
            });
        }
    }

    result.push(rings[rings.length - 1]);
    return result;
}

/** Distance along the sock from the toes to each ring. */
function distances(rings: Ring[]): number[] {
    const result = [0];
    for (let i = 1; i < rings.length; i++) {
        const a = rings[i - 1], b = rings[i];
        result.push(result[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
    }
    return result;
}

/**
 * Sweeps the rings into a tube. `u` runs around it (0.5 = top of the foot / front of the leg,
 * 0 and 1 = sole / back of the leg), `v` runs from the toes (0) to the cuff (1).
 */
function sweep(rings: Ring[]): MeshData {
    const along = distances(rings);
    const total = along[along.length - 1];
    const columns = SEGMENTS_AROUND + 1;

    const positions = new Float32Array(rings.length * columns * 3);
    const uvs = new Float32Array(rings.length * columns * 2);
    const indices = new Uint16Array((rings.length - 1) * SEGMENTS_AROUND * 6);

    rings.forEach((r, i) => {
        const tilt = r.tilt * Math.PI / 180;

        for (let j = 0; j < columns; j++) {
            const u = j / SEGMENTS_AROUND;
            const angle = Math.PI / 2 + (u - 0.5) * 2 * Math.PI;
            const depth = r.halfDepth * Math.sin(angle);
            const vertex = i * columns + j;

            positions.set([
                r.x + r.halfWidth * Math.cos(angle),
                r.y + depth * Math.sin(tilt),
                r.z + depth * Math.cos(tilt),
            ], vertex * 3);
            uvs.set([u, along[i] / total], vertex * 2);
        }
    });

    let k = 0;
    for (let i = 0; i < rings.length - 1; i++) {
        for (let j = 0; j < SEGMENTS_AROUND; j++) {
            const a = i * columns + j, b = a + 1, c = a + columns, d = c + 1;
            indices.set([a, b, c, b, d, c], k);
            k += 6;
        }
    }

    return { positions, uvs, indices };
}

const ringsFor = (length: SockLength) => RINGS.slice(0, TOP_RING[length] + 1);

export function sockMesh(length: SockLength): MeshData {
    return sweep(smoothRings(ringsFor(length)));
}

/** An invisible leg, a bit thinner than the sock, which hides the parts of the sock behind the real leg. */
export function legOccluderMesh(length: SockLength): MeshData {
    const top = RINGS[TOP_RING[length]];
    const leg = [...ringsFor(length).slice(ANKLE_RING - 1), { ...top, z: top.z + 0.5 }]
        .map(r => ({ ...r, halfWidth: r.halfWidth * 0.9, halfDepth: r.halfDepth * 0.9 }));

    return sweep(smoothRings(leg));
}

/** Turns a right foot mesh into a left foot one, keeping faces outwards and text readable. */
export function mirrorMesh(mesh: MeshData): MeshData {
    const positions = mesh.positions.slice();
    const uvs = mesh.uvs.slice();
    const indices = mesh.indices.slice();

    for (let i = 0; i < positions.length; i += 3) positions[i] = -positions[i];
    for (let i = 0; i < uvs.length; i += 2) uvs[i] = 1 - uvs[i];
    for (let i = 0; i < indices.length; i += 3) {
        const second = indices[i + 1];
        indices[i + 1] = indices[i + 2];
        indices[i + 2] = second;
    }

    return { positions, uvs, indices };
}

/** Length and areas of a sock, used to paint its texture. Areas are `v` values. */
export function sockLayout(length: SockLength) {
    const rings = ringsFor(length);
    const along = distances(rings);
    const total = along[along.length - 1];
    const v = (i: number) => along[i] / total;

    return {
        /** length divided by the distance around the leg */
        aspect: total / (2 * Math.PI * 0.15),
        toeEnd: v(TOE_RING),
        instep: (v(TOE_RING) + v(HEEL_RING)) / 2,
        heel: v(HEEL_RING),
        ankle: v(ANKLE_RING),
        cuffStart: 1 - 0.09 / total,
    };
}
