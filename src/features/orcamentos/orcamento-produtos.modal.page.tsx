import { Dialog, DialogTitle, DialogContent, DialogActions, TextField, FormControl, InputLabel, Select, Button } from "@mui/material";
import { NormalButton, ReportButton, WarningButton } from "src/components/buttons";
import { PaperComponent } from "src/components/dialogs";
import { OrcamentoProdutoGrid } from "./orcamentos.contracts";
import { toast } from "react-toastify";
import CorLookup from "../configuracoes/cor/cor-lookup.component";
import ProdutosLookup from "../produtos/produtos-lookup.component";
import { useEffect, useRef, useState } from "react";
import ImageUploader from "src/components/image-uploader/image-uploader.component";
import './orcamento.css';
import { ImageDownloader } from "src/components/image-downloader/image-downloader.component";
import { OrcamentosService } from "./orcamentos.service";
import { HelpService } from "../help/help.service";
import CircularLoader from "src/components/circular-loader";

export interface UpsertModalOrcamentoProdutosProps {
    current?: OrcamentoProdutoGrid,
    orcamentoobservacao?: string,
    onClose: (current?: OrcamentoProdutoGrid) => void
}

export default function UpsertModalOrcamentoProdutos(props: UpsertModalOrcamentoProdutosProps) {
    const isNew = !props.current || !props.current?.id;
    // The product as the team last knew it, to tell Slack what changed.
    const baseline = useRef(props.current ?? {} as OrcamentoProdutoGrid);
    const imgHandler = new ImageDownloader();
    const helpService = new HelpService();
    const orcamentosService = new OrcamentosService();

    const [isLoadingTrello, setIsLoadingTrello] = useState(false);
    const [isTrelloSaved, setIsTrelloSaved] = useState<boolean | null>(null);
    const [isLoadingImages, setIsLoadingImages] = useState(false);

    const [current, setCurrent] = useState(props.current ??
        {
            excluido: 0,
            genero: 0
        } as OrcamentoProdutoGrid);

    useEffect(() => {
        loadInfo();
        // eslint-disable-next-line
    }, [props.current]);

    const shouldShowTrelloButton = () => {
        return !isLoadingTrello && !isNew && current.fotoinicialbase64 && current.observacaotecnica2;
    }

    const onSendToTrello = async () => {
        if (!(current.id > 0)) {
            toast.warn('Salve o orçamento antes de enviar este produto para o Trello.');
            return;
        }

        try {
            setIsLoadingTrello(true);

            const photos = ['fotoinicial', 'fotoinicial2', 'fotoreal', 'fotoreal2'] as const;
            const previous = baseline.current;

            // The API talks to Trello and Slack, so no credentials reach the browser.
            const result = await orcamentosService.sendToTrello(current.orcamentoid, current.id, {
                observacaotecnica2: current.observacaotecnica2,
                observacaoanterior: previous.observacaotecnica2,
                fotoinicialbase64: current.fotoinicialbase64,
                fotoinicial2base64: current.fotoinicial2base64,
                fotorealbase64: current.fotorealbase64,
                fotoreal2base64: current.fotoreal2base64,
                fotosalteradas: photos.filter(photo => previous[`${photo}base64`] !== current[`${photo}base64`])
            });

            if (!result) {
                toast.info('O envio para o Trello está demorando e continua em segundo plano. Confira o card em alguns minutos.');
                return;
            }

            if (result.card_replaced)
                toast.warn('O card vinculado no Trello não existia mais. Um novo card foi criado.');

            toast.success(result.created
                ? 'Produto sincronizado no Trello com sucesso!'
                : 'Produto atualizado no Trello com sucesso!');

            if (!result.slack_sent)
                toast.warn('O card foi enviado, mas não foi possível avisar no Slack.');

            // If Slack failed, keep the old baseline so the next send still reports these changes.
            if (result.slack_sent) baseline.current = current;

            if (!result.created) setIsTrelloSaved(true);
            setCurrent(latest => ({ ...latest, trellocardid: result.card_id, trellosaved: true }));
        }
        catch (error: any) {
            const status = error?.response?.status;
            const data = error?.response?.data;

            if (status === 409) {
                toast.info('Este produto já está sendo enviado para o Trello. Aguarde um momento.');
                return;
            }

            // The card may have been created and linked before the failure.
            if (data?.card_id)
                setCurrent(latest => ({ ...latest, trellocardid: data.card_id }));

            if (data?.step) {
                // The API already reported this failure to the admin.
                toast.error(`Erro ao ${data.step}. ${status === 500 || status === 502 ? 'Tente novamente.' : data.message}`);
                return;
            }

            toast.error('Erro ao enviar o produto para o Trello. Tente novamente.');
            await helpService.sendToAdmin(`Erro ao enviar produto para o Trello do orçamento ${current.orcamentoid}, produto ${current.id}.\nStatus: ${status ?? 'sem resposta'}\n\n${error}`);
        }
        finally {
            setIsLoadingTrello(false);
        }
    }

    const loadInfo = async () => {
        if (!props.current) return;

        try {
            setIsLoadingImages(true);

            let req = { ...current };

            req['fotoinicialbase64'] = current.fotoinicialbase64 ?? await imgHandler.downloadOnFront(current.fotoinicial);

            req['fotoinicial2base64'] = current.fotoinicial2base64 ?? await imgHandler.downloadOnFront(current.fotoinicial2);

            req['fotorealbase64'] = current.fotorealbase64 ?? await imgHandler.downloadOnFront(current.fotoreal);

            req['fotoreal2base64'] = current.fotoreal2base64 ?? await imgHandler.downloadOnFront(current.fotoreal2);

            // Downloading a stored photo is not a change.
            baseline.current = req;
            setCurrent(req);
        }
        finally {
            setIsLoadingImages(false);
        }
    }

    const onSave = async () => {
        try {
            if (!formValidado()) {
                toast.error(`Existem campos obrigatórios não preenchidos.`);
                return;
            }

            if (isTrelloSaved === false && shouldShowTrelloButton() && !!current.trellocardid) {
                toast.warn(`Você alterou imagens ou observações técnicas. Considere enviar as alterações para o Trello.`);
            }

            props.onClose(current);
        } catch (error: any) {
            toast.error(error);
        }
        finally {
        }
    }

    const onCancelClose = async () => {
        if (isTrelloSaved === true && shouldShowTrelloButton() && !!current.trellocardid) {
            toast.warn(`Você alterou imagens ou observações técnicas. Considere enviar as alterações para o Trello.`);
        }

        props.onClose();
    }

    const formValidado = () => current.corid && current.produtoid && current.quantidade;

    type Drag = { id: string };
    const [dragFrom, setDragFrom] = useState<Drag>({} as Drag);
    const handleDrag = async (e: any) => {
        setDragFrom(e);
    }

    const handleDrop = async (to: any) => {
        const base64ImageNameTo = `${to.id}base64`;
        const base64ImageNameFrom = `${dragFrom.id}base64`;

        let localCurrent = { ...current };

        const keybase64ImageNameTo = base64ImageNameTo as keyof {};
        const keybase64ImageNameFrom = base64ImageNameFrom as keyof {};
        localCurrent[keybase64ImageNameTo] = localCurrent[keybase64ImageNameFrom];
        localCurrent[keybase64ImageNameFrom] = undefined as never;

        setCurrent(localCurrent);
    }

    const addImage = async (id: string, data: any) => {
        let localCurrent = { ...current };

        localCurrent[id as never] = undefined as never;
        localCurrent[`${id}base64` as never] = data as never;

        setCurrent(localCurrent);

        if (shouldShowTrelloButton() && id === 'fotoinicial' && !!current.trellocardid) {
            setIsTrelloSaved(false);
            setCurrent({ ...current, trellosaved: false });
        }
    }

    const cleanImage = async (nome: string) => {
        let localCurrent = { ...current };
        localCurrent[nome as never] = null as never;
        localCurrent[`${nome}base64` as never] = undefined as never;

        setCurrent(localCurrent);

        if (shouldShowTrelloButton() && nome === 'fotoinicial' && !!current.trellocardid) {
            setIsTrelloSaved(false);
            setCurrent({ ...current, trellosaved: false });
        }
    }

    const getTextFromOrcamento = async () => {
        setCurrent({ ...current, observacaotecnica1: props.orcamentoobservacao ?? '' });
    }

    return <>
        <Dialog
            open
            maxWidth="lg"
            fullWidth
            aria-labelledby="draggable-dialog-title"
            PaperComponent={PaperComponent}
            onClose={onCancelClose}
        >
            <DialogTitle id="draggable-dialog-title" style={{ cursor: 'move' }}>
                {isLoadingImages
                    ? 'Carregando...'
                    : isNew
                        ? `Novo Produto ao Orçamento (cliente ${props.current!.clienteid})`
                        : `Editando Produto '${props.current!.id}' do Orçamento (cliente ${props.current!.clienteid})`}
            </DialogTitle>
            <DialogContent>
                <div className='flex-container' style={{
                    display: 'flex',
                    flexDirection: 'column'
                }}>
                    <div style={{
                        display: 'flex',
                        width: '-webkit-fill-available',
                        gap: '10px'
                    }}>
                        <ProdutosLookup
                            sx={{
                                minWidth: '80%',
                                marginBottom: 5,
                            }}
                            onChange={async (c) => {
                                const local: OrcamentoProdutoGrid = {
                                    ...current,
                                    produtoid: c?.id ?? 0,
                                    produtodescricao: c?.descricao ?? '',
                                    produtovalor: parseFloat(c?.valorunitario ?? '0')
                                };
                                setCurrent(local);
                            }}

                            selectedId={current?.produtoid}
                        />
                        <CorLookup
                            sx={{
                                minWidth: '80%',
                                marginBottom: 5,
                            }}
                            style={{
                                width: '80%'
                            }}
                            onChange={async (c) => {
                                const local: OrcamentoProdutoGrid = {
                                    ...current,
                                    corid: c?.id ?? 0,
                                    cornome: c?.nome ?? ''
                                };

                                setCurrent(local);
                            }}
                            selectedId={current?.corid}
                        />

                    </div>
                    <div className="orcamento-container">
                        <TextField
                            className='txt-box'
                            id="quantidade"
                            label="Quantidade"
                            variant="outlined"
                            type="number"
                            value={current.quantidade}
                            InputLabelProps={{ shrink: true }}
                            onChange={(e) => setCurrent({ ...current, quantidade: parseInt(e.target.value) })} />
                        <FormControl variant="outlined" sx={{ minWidth: 120 }}>
                            <InputLabel
                                htmlFor="sexo-id"
                                id="sexo"
                                shrink>Sexo</InputLabel>
                            <Select
                                native
                                label="Sexo"
                                value={current.genero}
                                onChange={async (e) => setCurrent({ ...current, genero: parseInt(e.target.value as unknown as string) })}
                                inputProps={{
                                    name: 'sexo',
                                    id: 'sexo-orcamento-id'
                                }}
                            >
                                <option value={0}>Masculino</option>
                                <option value={1}>Feminino</option>
                            </Select>
                        </FormControl>
                    </div>
                    <div className="orcamento-container" style={{ gap: '33%' }}>
                        <InputLabel
                            htmlFor="cliente-search"
                            style={{ marginTop: 12 }}
                        >Fotos do Cliente</InputLabel>
                        <InputLabel
                            htmlFor="cliente-search"
                            style={{ marginTop: 12 }}
                        >Fotos de Produção</InputLabel>
                    </div>
                    <div className='orcamento-container' style={{
                        justifyContent: 'space-between',
                        marginBottom: '15px'
                    }}>
                        <ImageUploader
                            id="fotoinicial"
                            onChange={addImage}
                            onClickImage={(e) => cleanImage(e)}
                            photo={current.fotoinicialbase64}
                            handleDrag={handleDrag}
                            handleDrop={handleDrop}
                        />
                        <ImageUploader
                            id="fotoreal"
                            onChange={addImage}
                            onClickImage={(e) => cleanImage(e)}
                            photo={current.fotorealbase64}
                            handleDrag={handleDrag}
                            handleDrop={handleDrop}
                        />
                        <div style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'flex-end'
                        }}>
                            <Button onClick={getTextFromOrcamento} color="secondary" style={{
                                fontSize: '9px',
                                marginBottom: '15px',
                            }}>
                                Puxar obs. do orçamento
                            </Button>
                            <TextField
                                id="observacaotecnica1"
                                label="Observação do cliente"
                                variant="outlined"
                                value={current.observacaotecnica1}
                                InputLabelProps={{ shrink: true }}
                                onChange={(e) => setCurrent({ ...current, observacaotecnica1: e.target.value })}
                                multiline
                                rows={10}
                                sx={{
                                    width: '300px'
                                }} />
                        </div>
                    </div>
                    <div className='orcamento-container' style={{
                        justifyContent: 'space-between'
                    }}>
                        <ImageUploader
                            id="fotoinicial2"
                            onChange={addImage}
                            onClickImage={(e) => cleanImage(e)}
                            photo={current.fotoinicial2base64}
                            handleDrag={handleDrag}
                            handleDrop={handleDrop}
                        />
                        <ImageUploader
                            id="fotoreal2"
                            onChange={addImage}
                            onClickImage={(e) => cleanImage(e)}
                            photo={current.fotoreal2base64}
                            handleDrag={handleDrag}
                            handleDrop={handleDrop}
                        />

                        <TextField
                            id="observacaotecnica2"
                            label="Observação interna"
                            variant="outlined"
                            value={current.observacaotecnica2}
                            InputLabelProps={{ shrink: true }}
                            onChange={(e) => {
                                const shouldChangeTrelloState = shouldShowTrelloButton();
                                setCurrent({ ...current, observacaotecnica2: e.target.value, trellosaved: shouldChangeTrelloState ? false : current.trellosaved })

                                if (shouldChangeTrelloState) setIsTrelloSaved(false);
                            }}
                            multiline
                            rows={10}
                            sx={{
                                width: '300px'
                            }} />
                    </div>
                </div>
            </DialogContent>
            <DialogActions>
                {shouldShowTrelloButton() && <ReportButton onClick={onSendToTrello}>
                    {current.trellocardid ? 'Atualizar no Trello' : 'Enviar para o Trello'}
                </ReportButton>}
                {isLoadingTrello && <CircularLoader/>}
                <NormalButton onClick={onSave} color="primary">
                    Salvar
                </NormalButton>
                <WarningButton onClick={onCancelClose} color="secondary">
                    Cancelar
                </WarningButton>
            </DialogActions>
        </Dialog>
    </>
}