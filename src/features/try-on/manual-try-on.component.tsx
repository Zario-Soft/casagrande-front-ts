import { PhotoCamera } from '@mui/icons-material';
import { Box, Button, Slider, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { ChangeEvent, PointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import { TryOnViewProps } from './live-try-on.component';
import { drawCover } from './save-picture';
import { legOccluderMesh, mirrorMesh, sockMesh } from './sock-geometry';
import { addLights, buildMesh, createSockMaterial, refreshTexture } from './sock-3d';
import { useResize } from './use-resize';
import { loadThree } from './vendor';

type Foot = 'left' | 'right';

/** Where the user put the sock: screen pixels from the center, size factor and angles. */
interface Placement {
    x: number, y: number,
    scale: number,
    twist: number,
    turn: number,
    tilt: number,
}

const initialPlacement: Placement = { x: 0, y: 0, scale: 1, twist: 0, turn: 115, tilt: 15 };
const CAMERA_DISTANCE = 6;
const CAMERA_FOV = 30;

export default function ManualTryOn({ painted, version, length, captureRef }: TryOnViewProps) {
    const container = useRef<HTMLDivElement>(null);
    const video = useRef<HTMLVideoElement>(null);
    const photoImage = useRef<HTMLImageElement>(null);
    const sockCanvas = useRef<HTMLCanvasElement>(null);
    const stage = useRef<any>(null);
    const pointers = useRef(new Map<number, { x: number, y: number }>());

    const [ready, setReady] = useState(false);
    const [photo, setPhoto] = useState<string>();
    const [cameraBlocked, setCameraBlocked] = useState(false);
    const [foot, setFoot] = useState<Foot>('right');
    const [placement, setPlacement] = useState(initialPlacement);

    // camera, only while no photo was chosen
    useEffect(() => {
        if (photo) return;

        let stream: MediaStream | undefined;
        let cancelled = false;

        const open = async () => {
            stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
            if (cancelled) return stream.getTracks().forEach(t => t.stop());

            video.current!.srcObject = stream;
            await video.current!.play();
        };

        open().catch((e) => {
            console.error(e);
            if (!cancelled) setCameraBlocked(true);
        });

        return () => {
            cancelled = true;
            stream?.getTracks().forEach(t => t.stop());
        };
    }, [photo]);

    useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

    const render = useCallback(() => {
        const current = stage.current;
        if (current) current.renderer.render(current.scene, current.camera);
    }, []);

    // 3D scene
    useEffect(() => {
        let cancelled = false;
        let dispose = () => { };

        loadThree().then((THREE) => {
            if (cancelled) return;

            const renderer = new THREE.WebGLRenderer({ canvas: sockCanvas.current!, alpha: true, antialias: true, preserveDrawingBuffer: true });
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

            const scene = new THREE.Scene();
            addLights(THREE, scene);

            const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 100);
            camera.position.z = CAMERA_DISTANCE;

            // outside in: screen position, tilt, turn, model stood up
            const mover = new THREE.Group(), tilt = new THREE.Group(), turn = new THREE.Group(), stand = new THREE.Group();
            stand.rotation.x = -Math.PI / 2;
            mover.add(tilt);
            tilt.add(turn);
            turn.add(stand);
            scene.add(mover);

            stage.current = {
                THREE, renderer, scene, camera, mover, tilt, turn, stand,
                material: createSockMaterial(THREE, painted),
                occluderMaterial: new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }),
            };
            fitRenderer(stage.current, container.current!);
            setReady(true);

            dispose = () => {
                renderer.dispose();
                stage.current = null;
            };
        }).catch(console.error);

        return () => {
            cancelled = true;
            dispose();
        };
    }, [painted]);

    useResize(container, () => {
        if (!stage.current) return;
        fitRenderer(stage.current, container.current!);
        setPlacement(p => ({ ...p })); // placement is in pixels, apply it to the new size
    });

    // sock shape
    useEffect(() => {
        const current = stage.current;
        if (!ready || !current) return;
        const { THREE, stand, material, occluderMaterial } = current;

        stand.children.forEach((child: any) => child.geometry.dispose());
        stand.clear();

        const shape = (mesh: ReturnType<typeof sockMesh>) => foot === 'right' ? mesh : mirrorMesh(mesh);
        const sock = buildMesh(THREE, shape(sockMesh(length)), material);
        const leg = buildMesh(THREE, shape(legOccluderMesh(length)), occluderMaterial);
        leg.renderOrder = -1;
        stand.add(leg, sock);

        // turn around the middle of the sock
        sock.geometry.computeBoundingBox();
        const center = sock.geometry.boundingBox.getCenter(new THREE.Vector3());
        stand.position.set(-center.x, -center.z, center.y);
        render();
    }, [ready, length, foot, render]);

    useEffect(() => {
        if (ready && stage.current) {
            refreshTexture(stage.current.material);
            render();
        }
    }, [ready, version, render]);

    useEffect(() => {
        const current = stage.current;
        if (!ready || !current) return;

        const height = container.current!.clientHeight || 1;
        const unitsPerPixel = 2 * CAMERA_DISTANCE * Math.tan(CAMERA_FOV * Math.PI / 360) / height;

        current.mover.position.set(placement.x * unitsPerPixel, -placement.y * unitsPerPixel, 0);
        current.mover.scale.setScalar(placement.scale);
        current.mover.rotation.z = placement.twist;
        current.tilt.rotation.x = placement.tilt * Math.PI / 180;
        current.turn.rotation.y = placement.turn * Math.PI / 180;
        render();
    }, [ready, placement, render]);

    useEffect(() => {
        captureRef.current = async () => {
            const sock = sockCanvas.current!;
            const picture = document.createElement('canvas');
            picture.width = sock.width;
            picture.height = sock.height;
            const context = picture.getContext('2d')!;

            const image = photoImage.current;
            if (image) {
                drawCover(context, image, image.naturalWidth, image.naturalHeight, picture.width, picture.height);
            } else if (video.current) {
                drawCover(context, video.current, video.current.videoWidth, video.current.videoHeight, picture.width, picture.height);
            }

            render();
            context.drawImage(sock, 0, 0);
            return picture;
        };

        return () => { captureRef.current = null; };
    }, [captureRef, render]);

    const move = (e: PointerEvent) => {
        const points = pointers.current;
        const previous = points.get(e.pointerId);
        if (!previous) return;

        const next = { x: e.clientX, y: e.clientY };
        const other = Array.from(points.entries()).find(([id]) => id !== e.pointerId)?.[1];
        points.set(e.pointerId, next);

        if (!other) {
            setPlacement(p => ({ ...p, x: p.x + next.x - previous.x, y: p.y + next.y - previous.y }));
            return;
        }

        // two fingers: pinch to resize, twist to rotate
        const factor = Math.hypot(next.x - other.x, next.y - other.y) / (Math.hypot(previous.x - other.x, previous.y - other.y) || 1);
        const twist = Math.atan2(next.y - other.y, next.x - other.x) - Math.atan2(previous.y - other.y, previous.x - other.x);

        setPlacement(p => ({
            ...p,
            x: p.x + (next.x - previous.x) / 2,
            y: p.y + (next.y - previous.y) / 2,
            scale: clampScale(p.scale * factor),
            twist: p.twist - twist,
        }));
    };

    const release = (e: PointerEvent) => pointers.current.delete(e.pointerId);

    // the other foot is the mirror image, so the view is mirrored with it
    const chooseFoot = (value: Foot) => {
        setFoot(value);
        setPlacement(p => ({ ...p, turn: -p.turn, twist: -p.twist }));
    };

    const choosePhoto = (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) setPhoto(URL.createObjectURL(file));
        e.target.value = '';
    };

    const layer = { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' } as const;

    return <Box ref={container} sx={{ position: 'absolute', inset: 0, background: '#3a3f47', overflow: 'hidden' }}>
        {photo
            ? <img ref={photoImage} src={photo} alt="Sua foto" style={{ ...layer, objectFit: 'cover' }} />
            : <video ref={video} playsInline muted autoPlay style={{ ...layer, objectFit: 'cover' }} />}

        <canvas
            ref={sockCanvas}
            aria-label="Meia: arraste para posicionar, use dois dedos para aumentar e girar"
            style={{ ...layer, touchAction: 'none', cursor: 'move' }}
            onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            }}
            onPointerMove={move}
            onPointerUp={release}
            onPointerCancel={release}
            onWheel={(e) => setPlacement(p => ({ ...p, scale: clampScale(p.scale * (e.deltaY < 0 ? 1.08 : 0.92)) }))}
        />

        <Box sx={{ position: 'absolute', top: 12, left: 12, right: 12, color: '#fff', textShadow: '0 1px 3px #000' }}>
            <Typography variant="body2" role="status">
                {cameraBlocked && !photo
                    ? 'Não foi possível abrir a câmera. Escolha uma foto do seu pé.'
                    : 'Arraste a meia até o seu pé. Com dois dedos você aumenta e gira.'}
            </Typography>

            <Box sx={{ display: 'flex', gap: 1, mt: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                <ToggleButtonGroup size="small" exclusive value={foot} onChange={(_, value) => value && value !== foot && chooseFoot(value)} sx={{ background: '#fff' }}>
                    <ToggleButton value="left">Pé esquerdo</ToggleButton>
                    <ToggleButton value="right">Pé direito</ToggleButton>
                </ToggleButtonGroup>

                <Button size="small" variant="contained" component="label" startIcon={<PhotoCamera />}>
                    Usar uma foto
                    <input type="file" accept="image/*" hidden onChange={choosePhoto} />
                </Button>

                {photo && !cameraBlocked && <Button size="small" variant="contained" onClick={() => setPhoto(undefined)}>Voltar à câmera</Button>}
            </Box>
        </Box>

        {/* at the bottom, so they do not cover the sock on narrow screens */}
        <Box sx={{ position: 'absolute', bottom: 4, left: 24, right: 24, display: 'flex', gap: 4, color: '#fff', textShadow: '0 1px 3px #000' }}>
            <Box sx={{ flex: 1 }}>
                <Typography variant="caption">Girar</Typography>
                <Slider size="small" aria-label="Girar" min={-180} max={180} value={placement.turn}
                    onChange={(_, value) => setPlacement(p => ({ ...p, turn: value as number }))} />
            </Box>
            <Box sx={{ flex: 1 }}>
                <Typography variant="caption">Inclinar</Typography>
                <Slider size="small" aria-label="Inclinar" min={-30} max={90} value={placement.tilt}
                    onChange={(_, value) => setPlacement(p => ({ ...p, tilt: value as number }))} />
            </Box>
        </Box>
    </Box>;
}

function fitRenderer({ renderer, scene, camera }: any, element: HTMLElement) {
    const { clientWidth, clientHeight } = element;
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
}

const clampScale = (scale: number) => Math.min(3, Math.max(0.3, scale));
