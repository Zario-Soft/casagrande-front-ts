import { Fab, CardActionArea } from '@mui/material';
import { blue } from '@mui/material/colors';
import React, { useEffect, useState } from 'react';
import AddPhotoAlternateIcon from '@mui/icons-material/AddPhotoAlternate';
import ConfirmationDialog from '../dialogs/confirmation.dialog';

document.addEventListener("dragover", (event) => {
    event.preventDefault();
});

export interface ImageUploaderProps {
    id: string,
    onChange: (id: string, data: any) => void,
    onClickImage?: (id: string) => void,
    photo?: string,
    handleDrag: (props: ImageUploaderProps) => void,
    handleDrop: (props: ImageUploaderProps) => void,
}

const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.8;

function readAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// Shrinks the photo in the browser before it is stored, so the API body and Trello upload stay small.
// Falls back to the original file if the browser cannot decode it (e.g. HEIC).
async function resizeImage(file: File): Promise<string> {
    const original = await readAsDataUrl(file);
    if (!file.type.startsWith('image/')) return original;

    try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = reject;
            image.src = original;
        });

        const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);

        const ctx = canvas.getContext('2d');
        if (!ctx) return original;

        // JPEG has no transparency, so paint a white background first.
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    } catch {
        return original;
    }
}

export default function ImageUploader(props: ImageUploaderProps) {
    const [photo, setPhoto] = useState<string>();

    const inputId = `input-${props.id}`;

    const [dialogRemoveVisible, setDialogRemoveVisible] = useState(false);

    useEffect(() => {
        setPhoto(props.photo);
    }, [props.photo]);

    async function onChange(e: any) {
        const file: File | undefined = e.target.files[0];
        if (!file) return;

        const dataUrl = await resizeImage(file);
        await setPhoto(dataUrl);

        if (props.onChange)
            await props.onChange(props.id, dataUrl);
    }

    async function onDrop(_: any) {
        props.handleDrop(props);
    }

    function onDragEnd(e: any) {
        e.preventDefault();
        e.stopPropagation();
        //setDragFrom(undefined);
    }

    async function onDragFrom(e: any) {
        e.stopPropagation();

        props.handleDrag(props);
    }

    async function onRemove() {
        await setDialogRemoveVisible(true);
    }

    async function ok() {
        if (props.onClickImage)
            props.onClickImage(props.id);

        await setDialogRemoveVisible(false);
        await setPhoto(undefined);
    }

    return <>
        {!photo && <>
            <input
                accept="image/*"
                style={{ display: 'none' }}
                id={inputId}
                type="file"
                onChange={onChange} />
            <label
                htmlFor={inputId}
                onDrop={onDrop}
            >
                <Fab component="span" sx={{
                    color: blue[900],
                    margin: 10
                }}>
                    <AddPhotoAlternateIcon />
                </Fab>
            </label>
        </>}

        {photo && <div style={{
            maxWidth: '300px',
            maxHeight: '300px'
        }}>
            <CardActionArea
                onClick={onRemove}
                onDragEnd={onDragEnd}
                onDragStart={onDragFrom}
            >
                <img src={photo} alt={''} style={{
                    width: '100%',
                    maxHeight: '300px',
                }}/>
            </CardActionArea>
        </div>}

        {dialogRemoveVisible && <ConfirmationDialog
            title={'Deseja realmente apagar a imagem atual?'}
            text={'Fique tranquilo, se você não clicar em "Salvar", a imagem não será substituida.'}
            onConfirm={ok}
            onClose={async () => await setDialogRemoveVisible(false)}
        />}
    </>
}