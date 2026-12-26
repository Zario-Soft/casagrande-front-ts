import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { toast } from 'react-toastify';
import UpsertModalOrcamentoProdutos from './orcamento-produtos.modal.page';
import { OrcamentoProdutoGrid } from './orcamentos.contracts';

const mockSendToTrello = jest.fn();
const mockSendToAdmin = jest.fn();

jest.mock('./orcamentos.service', () => ({
    OrcamentosService: function () { return { sendToTrello: mockSendToTrello }; }
}));
jest.mock('../help/help.service', () => ({
    HelpService: function () { return { sendToAdmin: mockSendToAdmin }; }
}));
jest.mock('react-toastify', () => ({
    toast: { success: jest.fn(), error: jest.fn(), warn: jest.fn(), info: jest.fn() }
}));
jest.mock('../configuracoes/cor/cor-lookup.component', () => () => null);
jest.mock('../produtos/produtos-lookup.component', () => () => null);
// Stands in for the photo box: one button to pick a new photo.
jest.mock('src/components/image-uploader/image-uploader.component', () => ({ id, onChange }: any) =>
    <button onClick={() => onChange(id, `data:new-${id}`)}>trocar {id}</button>);
jest.mock('src/components/image-downloader/image-downloader.component', () => ({
    ImageDownloader: function () { return { downloadOnFront: async (path?: string) => path && `data:${path}` }; }
}));
jest.mock('src/components/buttons', () => {
    const Button = ({ onClick, children }: any) => <button onClick={onClick}>{children}</button>;
    return { NormalButton: Button, ReportButton: Button, WarningButton: Button };
});
jest.mock('src/components/dialogs', () => ({ PaperComponent: (props: any) => <div {...props} /> }));

const product = {
    id: 20,
    orcamentoid: 10,
    clienteid: 1,
    excluido: 0,
    genero: 0,
    observacaotecnica2: 'Meia azul',
    fotoinicialbase64: 'data:image/jpeg;base64,aGVsbG8=',
} as unknown as OrcamentoProdutoGrid;

const open = (current: OrcamentoProdutoGrid = product) =>
    render(<UpsertModalOrcamentoProdutos current={current} onClose={jest.fn()} />);

const click = (label: string) => fireEvent.click(screen.getByText(label));

beforeEach(() => jest.clearAllMocks());

test('asks the API to send the product and then offers to update the card', async () => {
    mockSendToTrello.mockResolvedValue({ card_id: 'abc', created: true, card_replaced: false, slack_sent: true });
    open();

    click('Enviar para o Trello');

    await screen.findByText('Atualizar no Trello');
    expect(mockSendToTrello).toHaveBeenCalledWith(10, 20, expect.objectContaining({
        observacaotecnica2: 'Meia azul',
        fotoinicialbase64: product.fotoinicialbase64,
        fotosalteradas: [],
    }));
    expect(toast.success).toHaveBeenCalledWith('Produto sincronizado no Trello com sucesso!');
    expect(toast.warn).not.toHaveBeenCalled();
});

test('warns when Slack could not be told', async () => {
    mockSendToTrello.mockResolvedValue({ card_id: 'abc', created: false, card_replaced: false, slack_sent: false });
    open({ ...product, trellocardid: 'abc' });

    click('Atualizar no Trello');

    await waitFor(() => expect(toast.warn).toHaveBeenCalledWith('O card foi enviado, mas não foi possível avisar no Slack.'));
    expect(toast.success).toHaveBeenCalledWith('Produto atualizado no Trello com sucesso!');
});

test('explains when the API is still sending', async () => {
    mockSendToTrello.mockResolvedValue(null);
    open();

    click('Enviar para o Trello');

    await waitFor(() => expect(toast.info).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
});

test('shows the failing step without reporting it to the admin twice', async () => {
    mockSendToTrello.mockRejectedValue({
        response: { status: 502, data: { step: 'enviar as imagens para o Trello', card_id: 'abc' } }
    });
    open();

    click('Enviar para o Trello');

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Erro ao enviar as imagens para o Trello. Tente novamente.'));
    await screen.findByText('Atualizar no Trello');
    expect(mockSendToAdmin).not.toHaveBeenCalled();
});

test('reports failures the API never saw', async () => {
    mockSendToTrello.mockRejectedValue(new Error('Network Error'));
    open();

    click('Enviar para o Trello');

    await waitFor(() => expect(mockSendToAdmin).toHaveBeenCalled());
});

test('asks to save a new product before sending it', () => {
    open({ ...product, id: -1 });

    click('Enviar para o Trello');

    expect(mockSendToTrello).not.toHaveBeenCalled();
    expect(toast.warn).toHaveBeenCalledWith('Salve o orçamento antes de enviar este produto para o Trello.');
});

// A saved product as the API returns it: photo paths only, content is downloaded on open.
const stored = {
    ...product,
    trellocardid: 'abc',
    fotoinicialbase64: undefined,
    fotoinicial: '/cliente.jpg',
    fotoreal: '/producao.jpg',
} as OrcamentoProdutoGrid;

const sentPhotos = (call: number) => mockSendToTrello.mock.calls[call][2].fotosalteradas;

const sendUpdate = async (times: number) => {
    fireEvent.click(await screen.findByText('Atualizar no Trello'));
    await waitFor(() => expect(mockSendToTrello).toHaveBeenCalledTimes(times));
    await screen.findByText('Atualizar no Trello');
};

const updated = { card_id: 'abc', created: false, card_replaced: false, slack_sent: true };

test('does not report photos that were only downloaded as changed', async () => {
    mockSendToTrello.mockResolvedValue(updated);
    open(stored);

    await sendUpdate(1);

    expect(sentPhotos(0)).toEqual([]);
});

test('reports a replaced photo once, not again on the next send', async () => {
    mockSendToTrello.mockResolvedValue(updated);
    open(stored);
    await screen.findByText('Atualizar no Trello');

    click('trocar fotoreal');
    await sendUpdate(1);
    await sendUpdate(2);

    expect(sentPhotos(0)).toEqual(['fotoreal']);
    expect(sentPhotos(1)).toEqual([]);
});

test('reports the change again when the team was not told', async () => {
    mockSendToTrello.mockResolvedValue({ ...updated, slack_sent: false });
    open(stored);
    await screen.findByText('Atualizar no Trello');

    click('trocar fotoreal');
    await sendUpdate(1);
    await sendUpdate(2);

    expect(sentPhotos(1)).toEqual(['fotoreal']);
});
