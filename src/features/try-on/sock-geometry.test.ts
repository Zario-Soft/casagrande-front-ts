import { legOccluderMesh, MeshData, mirrorMesh, sockLayout, sockMesh, SockLength } from './sock-geometry';

const LENGTHS: SockLength[] = ['short', 'medium', 'long'];

const vertices = (mesh: MeshData) => Array.from({ length: mesh.positions.length / 3 },
    (_, i) => Array.from(mesh.positions.slice(i * 3, i * 3 + 3)));
const top = (mesh: MeshData) => Math.max(...vertices(mesh).map(v => v[2]));

/** Signed volume of the triangles: positive when the faces of a tube point outwards. */
function volume(mesh: MeshData) {
    const points = vertices(mesh);
    let total = 0;
    for (let i = 0; i < mesh.indices.length; i += 3) {
        const [a, b, c] = [points[mesh.indices[i]], points[mesh.indices[i + 1]], points[mesh.indices[i + 2]]];
        total += a[0] * (b[1] * c[2] - b[2] * c[1])
            - a[1] * (b[0] * c[2] - b[2] * c[0])
            + a[2] * (b[0] * c[1] - b[1] * c[0]);
    }
    return total / 6;
}

describe('sock geometry', () => {
    it.each(LENGTHS)('builds a valid %s sock', (length) => {
        const mesh = sockMesh(length);

        expect(mesh.positions.every(Number.isFinite)).toBe(true);
        expect(mesh.uvs.every(v => v >= 0 && v <= 1)).toBe(true);
        expect(Math.max(...Array.from(mesh.indices))).toBeLessThan(mesh.positions.length / 3);
        expect(volume(mesh)).toBeGreaterThan(0);
    });

    it('gets taller with the length', () => {
        const [short, medium, long] = LENGTHS.map(length => top(sockMesh(length)));

        expect(short).toBeLessThan(medium);
        expect(medium).toBeLessThan(long);
    });

    it.each(LENGTHS)('hides what is behind a leg which goes above a %s sock', (length) => {
        expect(top(legOccluderMesh(length))).toBeGreaterThan(top(sockMesh(length)));
    });

    it('mirrors the right foot into a left one with faces still outwards', () => {
        const right = sockMesh('medium');
        const left = mirrorMesh(right);

        expect(left.positions[0]).toBeCloseTo(-right.positions[0]);
        expect(left.uvs[2]).toBeCloseTo(1 - right.uvs[2]);
        expect(volume(left)).toBeCloseTo(volume(right));
    });

    it.each(LENGTHS)('lays out the %s sock from toes to cuff', (length) => {
        const { toeEnd, instep, heel, ankle, cuffStart } = sockLayout(length);

        expect([0, toeEnd, instep, heel, ankle, cuffStart, 1]).toEqual(
            [0, toeEnd, instep, heel, ankle, cuffStart, 1].slice().sort((a, b) => a - b));
    });
});
