import { Dialog, DialogTitle, DialogContent, TextField, DialogActions, IconButton } from "@mui/material"
import { WarningButton } from "src/components/buttons"
import { PaperComponent } from "src/components/dialogs"
import { ContentCopy, Launch } from "@mui/icons-material"
import { toast } from "react-toastify"

export interface OrcamentoCodeModalProps {
    url: string,
    tryOnUrl: string,
    id: number,
    onClose: () => void,
}

function LinkRow({ id, label, url }: { id: string, label: string, url: string }) {
    return <div style={{
        display: 'flex',
        maxWidth: '600px',
        marginBottom: '16px'
    }}>
        <TextField
            className='txt-box txt-box-big'
            id={id}
            label={label}
            variant="outlined"
            value={url}
            sx={{
                width: '600px'
            }}
        />
        <IconButton color="primary" aria-label={`Copiar link: ${label}`} component="span" onClick={() => {
            navigator.clipboard.writeText(url);
            toast.success('Link copiado com sucesso!');
        }}
            style={{ marginTop: -5 }}>
            <ContentCopy />
        </IconButton>

        <IconButton color="primary" aria-label={`Abrir link: ${label}`} component="span" onClick={() => {
            window.open(url, '_blank');
        }}
            style={{ marginTop: -5 }}>
            <Launch />
        </IconButton>
    </div>
}

export default function OrcamentoCodeModal(props: OrcamentoCodeModalProps) {
    const { onClose } = props;

    return <>
        <Dialog
            open
            maxWidth="lg"
            fullWidth
            aria-labelledby="draggable-dialog-title"
            PaperComponent={PaperComponent}
        >
            <DialogTitle id="draggable-dialog-title" style={{ cursor: 'move' }}>
                {`Novo Link para Orçamento ${props.id}`}
            </DialogTitle>
            <DialogContent sx={{
                display: 'flex',
                justifyContent: 'center'
            }}>
                {props.url && <div style={{ marginTop: '20px' }}>
                    <LinkRow id="nome" label="Cadastro do cliente" url={props.url} />
                    <LinkRow id="try-on-link" label="Provar a meia no pé" url={props.tryOnUrl} />
                </div>}
            </DialogContent>
            <DialogActions>
                <WarningButton onClick={() => onClose()} color="secondary">
                    Fechar
                </WarningButton>
            </DialogActions>
        </Dialog>
    </>
}