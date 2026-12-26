import { CameraAlt, PanTool } from '@mui/icons-material';
import { Box, Button, Typography } from '@mui/material';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import DesignPanel, { QuotePhoto } from './design-panel.component';
import LiveTryOn from './live-try-on.component';
import ManualTryOn from './manual-try-on.component';
import { savePicture } from './save-picture';
import { SockLength } from './sock-geometry';
import { readSockPhoto, SockPhoto } from './sock-photo';
import { defaultDesign, paintSock, SockDesign } from './sock-texture';
import { getTryOnItems, getTryOnPhoto } from './try-on.service';

type Mode = 'live' | 'manual';

/** Biggest side of a sock photo, enough for the texture and quick to analyze. */
const PHOTO_SIZE = 1600;

function loadImage(blob: Blob): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(blob);
        const image = new Image();
        image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
        image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Invalid image')); };
        image.src = url;
    });
}

function findSock(image: HTMLImageElement): SockPhoto | null {
    const scale = Math.min(1, PHOTO_SIZE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);

    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    return readSockPhoto(context.getImageData(0, 0, canvas.width, canvas.height));
}

/**
 * Public page where a client sees a sock on their own foot. Everything from the camera
 * stays on the device. `?code=` loads the art of a quote.
 */
export default function TryOn() {
    const [searchParams, setSearchParams] = useSearchParams();
    const code = searchParams.get('code');
    const modeParam = searchParams.get('mode');
    const mode: Mode | undefined = modeParam === 'live' || modeParam === 'manual' ? modeParam : undefined;

    const [design, setDesign] = useState<SockDesign>(defaultDesign);
    const [length, setLength] = useState<SockLength>('medium');
    const [version, setVersion] = useState(0);
    const [quotePhotos, setQuotePhotos] = useState<QuotePhoto[]>([]);
    const [selectedPhoto, setSelectedPhoto] = useState<QuotePhoto>();
    const [message, setMessage] = useState('');
    const captureRef = useRef<(() => Promise<HTMLCanvasElement | null>) | null>(null);
    const latestImageRequest = useRef(0);

    const painted = useMemo(() => document.createElement('canvas'), []);

    useEffect(() => {
        paintSock(painted, design, length);
        setVersion(v => v + 1);
    }, [painted, design, length]);

    const changeDesign = useCallback((changes: Partial<SockDesign>) => setDesign(d => ({ ...d, ...changes })), []);

    const applyImage = useCallback(async (source: Promise<Blob> | Blob) => {
        const request = ++latestImageRequest.current;
        setMessage('');

        try {
            const image = await loadImage(await source);
            if (request === latestImageRequest.current) changeDesign({ image });
        } catch (e) {
            console.error(e);
            setMessage('Não foi possível abrir essa imagem.');
        }
    }, [changeDesign]);

    const applySockPhoto = useCallback(async (file: Blob) => {
        setMessage('');

        try {
            const photo = findSock(await loadImage(file));
            if (photo) changeDesign({ photo, openToe: photo.openToe });
            else setMessage('Não encontrei a meia na foto. Use uma foto de lado, com os dedos para baixo e fundo liso.');
        } catch (e) {
            console.error(e);
            setMessage('Não foi possível abrir essa imagem.');
        }
    }, [changeDesign]);

    const selectPhoto = useCallback((photo: QuotePhoto) => {
        if (!code) return;
        setSelectedPhoto(photo);
        applyImage(getTryOnPhoto(code, photo.item.id, photo.photo));
    }, [code, applyImage]);

    useEffect(() => {
        if (!code) return;
        let cancelled = false;

        getTryOnItems(code).then(items => {
            if (cancelled) return;
            const photos = items.flatMap(item => item.fotos.map(photo => ({ item, photo })));
            setQuotePhotos(photos);

            if (photos.length) selectPhoto(photos[0]);
            else setMessage('Este orçamento ainda não tem arte. Você pode enviar a sua.');
        }).catch(e => {
            console.error(e);
            if (!cancelled) setMessage('Não foi possível carregar o orçamento. Você pode enviar a sua arte.');
        });

        return () => { cancelled = true; };
    }, [code, selectPhoto]);

    const setMode = useCallback((next: Mode) => {
        setSearchParams(params => {
            params.set('mode', next);
            return params;
        }, { replace: true });
    }, [setSearchParams]);

    const onUnavailable = useCallback(() => {
        setMessage('A câmera ao vivo não funcionou neste aparelho. Ajuste a meia com o dedo.');
        setMode('manual');
    }, [setMode]);

    const save = async () => {
        const picture = await captureRef.current?.();
        if (picture) await savePicture(picture);
    };

    if (!mode) {
        return <Box sx={{ maxWidth: 420, mx: 'auto', p: 3, textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Typography variant="h4" component="h1">Prove sua meia</Typography>
            <Typography>
                Veja como a meia fica no seu pé usando a câmera do celular.
                As imagens ficam só no seu aparelho, nada é enviado.
            </Typography>
            <Button size="large" variant="contained" startIcon={<CameraAlt />} onClick={() => setMode('live')}>
                Ver no meu pé
            </Button>
            <Button size="large" variant="outlined" startIcon={<PanTool />} onClick={() => setMode('manual')}>
                Posicionar com o dedo
            </Button>
            <Typography variant="body2" color="text.secondary">
                Na câmera ao vivo, sente-se, apoie o pé no chão e mostre o pé inteiro, do calcanhar aos dedos.
            </Typography>
        </Box>;
    }

    const view = { painted, version, length, captureRef };

    return <Box sx={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: '#000' }}>
        <Box sx={{ position: 'relative', flex: 1, minHeight: 0 }}>
            {mode === 'live'
                ? <LiveTryOn
                    {...view}
                    barefootNetwork={searchParams.get('net') === 'barefoot'}
                    debug={searchParams.get('debug') === '1'}
                    onUnavailable={onUnavailable}
                />
                : <ManualTryOn {...view} />}
        </Box>

        <Box sx={{ position: 'relative', zIndex: 10, background: '#fff' }}>
            {message && <Typography role="alert" variant="body2" sx={{ px: 2, pt: 1 }}>{message}</Typography>}

            <Box sx={{ display: 'flex', gap: 1, px: 1.5, pt: 1 }}>
                <Button fullWidth variant="contained" onClick={save}>Salvar foto</Button>
                <Button fullWidth variant="outlined" onClick={() => setMode(mode === 'live' ? 'manual' : 'live')}>
                    {mode === 'live' ? 'Posicionar com o dedo' : 'Câmera ao vivo'}
                </Button>
            </Box>

            <DesignPanel
                design={design}
                onChange={changeDesign}
                length={length}
                onLengthChange={setLength}
                onImageFile={file => { setSelectedPhoto(undefined); applyImage(file); }}
                onSockPhotoFile={applySockPhoto}
                quotePhotos={quotePhotos}
                selectedPhoto={selectedPhoto}
                onSelectPhoto={selectPhoto}
            />
        </Box>
    </Box>;
}
