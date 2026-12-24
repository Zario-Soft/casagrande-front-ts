import { ExpandLess, ExpandMore, FileUpload, PhotoCamera } from '@mui/icons-material';
import { Box, Button, Checkbox, Chip, Collapse, FormControlLabel, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { ChangeEvent, useState } from 'react';
import { SockLength } from './sock-geometry';
import { SockDesign } from './sock-texture';
import { TryOnItem } from './try-on.service';

const BASE_COLORS = ['#f4f1ea', '#1c1c1c', '#9aa0a6', '#1d3f72', '#b3261e', '#1f6b45', '#f2c230', '#e98fb0'];
const ACCENT_COLORS = ['#1d3f72', '#1c1c1c', '#f4f1ea', '#b3261e', '#1f6b45', '#f2c230'];

export interface QuotePhoto {
    item: TryOnItem,
    photo: number,
}

interface DesignPanelProps {
    design: SockDesign,
    onChange: (changes: Partial<SockDesign>) => void,
    length: SockLength,
    onLengthChange: (length: SockLength) => void,
    onImageFile: (file: File) => void,
    onSockPhotoFile: (file: File) => void,
    quotePhotos: QuotePhoto[],
    selectedPhoto?: QuotePhoto,
    onSelectPhoto: (photo: QuotePhoto) => void,
}

function Swatches({ label, colors, value, onPick }: { label: string, colors: string[], value: string, onPick: (color: string) => void }) {
    return <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
        <Typography variant="body2" sx={{ width: 64 }}>{label}</Typography>
        {colors.map(color => <Box
            key={color}
            component="button"
            type="button"
            aria-label={`${label} ${color}`}
            aria-pressed={color === value}
            onClick={() => onPick(color)}
            sx={{
                width: 26, height: 26, borderRadius: '50%', background: color, cursor: 'pointer', p: 0,
                border: color === value ? '3px solid #ff9800' : '1px solid #888',
            }}
        />)}
        <input type="color" aria-label={`${label}: outra cor`} value={value} onChange={e => onPick(e.target.value)} />
    </Box>;
}

export default function DesignPanel(props: DesignPanelProps) {
    const { design, onChange, length, onLengthChange, onImageFile, onSockPhotoFile, quotePhotos, selectedPhoto, onSelectPhoto } = props;
    const [open, setOpen] = useState(false);

    const chooseFile = (use: (file: File) => void) => (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) use(file);
        e.target.value = '';
    };

    const sockPhotoButton = <Button variant="outlined" component="label" startIcon={<PhotoCamera />}>
        {design.photo ? 'Trocar foto da meia' : 'Usar foto de uma meia pronta'}
        <input type="file" accept="image/*" hidden aria-label="Foto da meia" onChange={chooseFile(onSockPhotoFile)} />
    </Button>;

    return <Box sx={{ background: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16, p: 1.5 }}>
        <Button fullWidth size="small" onClick={() => setOpen(!open)} endIcon={open ? <ExpandMore /> : <ExpandLess />} aria-expanded={open}>
            Personalizar meia
        </Button>

        <Collapse in={open}>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, maxHeight: '35vh', overflowY: 'auto', pt: 1 }}>
                <ToggleButtonGroup size="small" exclusive fullWidth value={length} onChange={(_, value) => value && onLengthChange(value)}>
                    <ToggleButton value="short">Soquete</ToggleButton>
                    <ToggleButton value="medium">Cano médio</ToggleButton>
                    <ToggleButton value="long">Cano longo</ToggleButton>
                </ToggleButtonGroup>

                {design.photo ? <>
                    <FormControlLabel
                        control={<Checkbox checked={!!design.openToe} onChange={e => onChange({ openToe: e.target.checked })} />}
                        label="Dedos de fora (sem ponteira)"
                    />
                    {sockPhotoButton}
                    <Button size="small" onClick={() => onChange({ photo: undefined })}>Voltar a personalizar</Button>
                </> : <>
                    {quotePhotos.length > 0 && <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                        {quotePhotos.map(q => {
                            const selected = selectedPhoto?.item.id === q.item.id && selectedPhoto.photo === q.photo;
                            const label = [q.item.produto, q.item.cor, q.item.genero].filter(Boolean).join(' · ')
                                + (q.item.fotos.length > 1 ? ` (arte ${q.photo})` : '');

                            return <Chip key={`${q.item.id}-${q.photo}`} label={label} color={selected ? 'primary' : 'default'} onClick={() => onSelectPhoto(q)} />;
                        })}
                    </Box>}

                    <Swatches label="Cor" colors={BASE_COLORS} value={design.baseColor} onPick={baseColor => onChange({ baseColor })} />
                    <Swatches label="Detalhe" colors={ACCENT_COLORS} value={design.accentColor} onPick={accentColor => onChange({ accentColor })} />

                    <ToggleButtonGroup size="small" exclusive fullWidth value={design.pattern} onChange={(_, pattern) => pattern && onChange({ pattern })}>
                        <ToggleButton value="plain">Lisa</ToggleButton>
                        <ToggleButton value="stripes">Listras</ToggleButton>
                        <ToggleButton value="dots">Bolinhas</ToggleButton>
                    </ToggleButtonGroup>

                    <Button variant="outlined" component="label" startIcon={<FileUpload />}>
                        Enviar minha arte
                        <input type="file" accept="image/*" hidden onChange={chooseFile(onImageFile)} />
                    </Button>

                    {design.image && <>
                        <ToggleButtonGroup size="small" exclusive fullWidth value={design.placement} onChange={(_, placement) => placement && onChange({ placement })}>
                            <ToggleButton value="front">Arte na frente</ToggleButton>
                            <ToggleButton value="sides">Nas laterais</ToggleButton>
                            <ToggleButton value="cover">Meia toda</ToggleButton>
                        </ToggleButtonGroup>

                        <FormControlLabel
                            control={<Checkbox checked={design.removeWhite} onChange={e => onChange({ removeWhite: e.target.checked })} />}
                            label="Tirar o fundo branco da arte"
                        />
                        <Button size="small" onClick={() => onChange({ image: undefined })}>Remover arte</Button>
                    </>}

                    {sockPhotoButton}
                </>}
            </Box>
        </Collapse>
    </Box>;
}
