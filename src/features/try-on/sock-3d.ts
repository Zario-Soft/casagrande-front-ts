import { MeshData } from './sock-geometry';

export function buildMesh(THREE: any, data: MeshData, material: any): any {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
    geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
    geometry.computeVertexNormals();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    return mesh;
}

export function createSockMaterial(THREE: any, painted: HTMLCanvasElement): any {
    const texture = new THREE.CanvasTexture(painted);
    // the canvas size is not a power of two
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;

    // transparent parts of the texture are holes: a sock with the toes out
    return new THREE.MeshLambertMaterial({ map: texture, alphaTest: 0.5 });
}

/** Uploads the canvas again after it was repainted (its size can change with the sock length). */
export function refreshTexture(material: any) {
    material.map.dispose();
    material.map.needsUpdate = true;
}

export function addLights(THREE: any, scene: any) {
    const sun = new THREE.DirectionalLight(0xffffff, 0.35);
    sun.position.set(0.4, 0.8, 1);
    scene.add(new THREE.AmbientLight(0xffffff, 0.78), sun);
}
