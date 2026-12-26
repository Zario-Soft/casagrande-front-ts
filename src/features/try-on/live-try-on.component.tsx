import { Box, CircularProgress, Typography } from '@mui/material';
import { MutableRefObject, useEffect, useRef, useState } from 'react';
import { legOccluderMesh, sockMesh, SockLength } from './sock-geometry';
import { addLights, buildMesh, createSockMaterial, refreshTexture } from './sock-3d';
import { useResize } from './use-resize';
import { loadTracker, VENDOR_URL } from './vendor';

export interface TryOnViewProps {
    /** the painted sock, see `paintSock` */
    painted: HTMLCanvasElement,
    /** changes every time `painted` is repainted */
    version: number,
    length: SockLength,
    /** set by the view: returns the current picture (camera + sock) */
    captureRef: MutableRefObject<(() => Promise<HTMLCanvasElement | null>) | null>,
}

interface LiveTryOnProps extends TryOnViewProps {
    barefootNetwork?: boolean,
    debug?: boolean,
    onUnavailable: () => void,
}

// destroying the tracker takes a while, a new one must wait for it
let previousDestroy: Promise<unknown> = Promise.resolve();

export default function LiveTryOn(props: LiveTryOnProps) {
    const { painted, version, length, captureRef, barefootNetwork, debug, onUnavailable } = props;

    const container = useRef<HTMLDivElement>(null);
    const videoCanvas = useRef<HTMLCanvasElement>(null);
    const sockCanvas = useRef<HTMLCanvasElement>(null);
    const session = useRef<{ THREE: any, tracker: any, scene: any, material: any } | null>(null);
    const [ready, setReady] = useState(false);
    const [footFound, setFootFound] = useState(false);
    const unavailable = useRef(onUnavailable);
    unavailable.current = onUnavailable;

    useEffect(() => {
        let cancelled = false;
        let started: Promise<any> | null = null;
        let tracker: any = null;
        let captureRequest: ((picture: HTMLCanvasElement) => void) | null = null;

        const start = async () => {
            const loaded = await loadTracker();
            await previousDestroy;
            if (cancelled) return;

            tracker = loaded.tracker;
            const video = videoCanvas.current!, sock = sockCanvas.current!;
            const size = canvasSize(container.current!);
            for (const canvas of [video, sock]) {
                canvas.width = size.width;
                canvas.height = size.height;
            }

            let found = false;

            // settings from the library's foot demo
            started = tracker.init({
                handTrackerCanvas: video,
                VTOCanvas: sock,
                NNsPaths: [`${VENDOR_URL}/${barefootNetwork ? 'NN_BAREFOOT_3' : 'NN_FOOT_31'}.json`],
                maxHandsDetected: 2,
                threshold: barefootNetwork ? 0.6 : 0.9,
                poseLandmarksLabels: ['ankleBack', 'ankleOut', 'ankleIn', 'ankleFront',
                    'heelBackOut', 'heelBackIn', 'pinkyToeBaseTop', 'middleToeBaseTop', 'bigToeBaseTop'],
                enableFlipObject: true,
                cameraZoom: 1,
                freeZRot: false,
                scanSettings: {
                    multiDetectionSearchSlotsRate: 0.5,
                    multiDetectionMaxOverlap: 0.3,
                    multiDetectionOverlapScaleXY: [0.5, 1],
                    multiDetectionEqualizeSearchSlotScale: true,
                    multiDetectionForceSearchOnOtherSide: true,
                    multiDetectionForceChirality: 1,
                    disableIsRightHandNNEval: true,
                    overlapFactors: [1, 1, 1],
                    translationScalingFactors: [0.3, 0.3, 1],
                    nScaleLevels: 2,
                    scale0Factor: 0.5,
                },
                stabilizationSettings: { NNSwitchMask: { isRightHand: false, isFlipped: false } },
                landmarksStabilizerSpec: { minCutOff: 0.001, beta: 5 },
                debugDisplayLandmarks: debug,
                callbackTrack: (states: any) => {
                    const detected = [].concat(states).some((s: any) => s.isDetected);
                    if (detected !== found) {
                        found = detected;
                        setFootFound(detected);
                    }

                    // the camera canvas can only be read while a frame is being drawn
                    if (captureRequest) {
                        const picture = document.createElement('canvas');
                        picture.width = video.width;
                        picture.height = video.height;
                        const context = picture.getContext('2d')!;
                        context.drawImage(video, 0, 0);
                        if (detected) context.drawImage(sock, 0, 0);
                        captureRequest(picture);
                        captureRequest = null;
                    }
                },
            });

            const three = await started;
            if (cancelled) return;

            video.style.zIndex = '1'; // iOS Safari draws the canvases in the wrong order otherwise
            addLights(loaded.THREE, three.scene);
            session.current = { THREE: loaded.THREE, tracker, scene: three.scene, material: createSockMaterial(loaded.THREE, painted) };
            captureRef.current = () => new Promise(resolve => { captureRequest = resolve; });
            setReady(true);
        };

        start().catch((e) => {
            console.error(e);
            if (!cancelled) unavailable.current();
        });

        return () => {
            cancelled = true;
            session.current = null;
            captureRef.current = null;

            if (started) {
                previousDestroy = started
                    .then(() => tracker.destroy())
                    .catch((e: unknown) => console.error(e));
            }
        };
    }, [painted, captureRef, barefootNetwork, debug]);

    useResize(container, () => {
        if (!session.current) return;
        const { width, height } = canvasSize(container.current!);
        session.current.tracker.resize(width, height);
    });

    // (re)build the sock when its length changes
    useEffect(() => {
        const current = session.current;
        if (!ready || !current) return;
        const { THREE, tracker, scene, material } = current;

        tracker.clear_threeObjects(true);
        const sock = buildMesh(THREE, sockMesh(length), material);
        tracker.add_threeObject(sock);
        // its own material: the holes of the sock texture must not be holes in the leg
        tracker.add_threeOccluder(buildMesh(THREE, legOccluderMesh(length), new THREE.MeshBasicMaterial()));
        fixLeftFootText(scene, sock);
    }, [ready, length]);

    useEffect(() => {
        if (ready && session.current) refreshTexture(session.current.material);
    }, [ready, version]);

    const canvasStyle = { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' } as const;

    return <Box ref={container} sx={{ position: 'absolute', inset: 0, background: '#000', overflow: 'hidden' }}>
        <canvas ref={videoCanvas} style={{ ...canvasStyle, zIndex: 1 }} />
        <canvas ref={sockCanvas} style={{ ...canvasStyle, zIndex: 2 }} />

        <Box sx={{ position: 'absolute', zIndex: 3, top: 16, left: 0, right: 0, textAlign: 'center', pointerEvents: 'none' }}>
            {!ready && <CircularProgress sx={{ display: 'block', mx: 'auto', mb: 1, color: '#fff' }} />}
            <Typography role="status" sx={{ display: 'inline-block', px: 2, py: 0.5, borderRadius: 4, color: '#fff', background: 'rgba(0,0,0,0.6)' }}>
                {!ready ? 'Preparando a câmera…' : footFound ? 'Pé encontrado!' : 'Aponte a câmera para o seu pé'}
            </Typography>
        </Box>
    </Box>;
}

/** Canvas pixels for the space it takes on screen, limited to keep slower phones fluid. */
function canvasSize(element: HTMLElement) {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);

    return { width: Math.round(element.clientWidth * ratio), height: Math.round(element.clientHeight * ratio) };
}

/**
 * The tracking library makes the left foot by mirroring the right one, which also mirrors
 * the print. Flip the print back on the mirrored copies.
 */
function fixLeftFootText(scene: any, sock: any) {
    const done = new Set<any>([sock.geometry]); // used by the right foot copies

    scene.traverse((object: any) => {
        const geometry = object.geometry;
        if (!object.isMesh || object.userData.isOccluder || done.has(geometry)) return;

        const uv = geometry.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
        uv.needsUpdate = true;
        done.add(geometry);
    });
}
