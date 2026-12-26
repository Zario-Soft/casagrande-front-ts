import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TryOn from './try-on.page';
import { getTryOnItems } from './try-on.service';

jest.mock('./try-on.service', () => ({ getTryOnItems: jest.fn(), getTryOnPhoto: jest.fn() }));
jest.mock('./vendor', () => ({
    VENDOR_URL: '',
    loadThree: () => new Promise(() => { }),
    loadTracker: () => Promise.reject(new Error('no camera')),
}));

const renderPage = (url: string) => render(<MemoryRouter initialEntries={[url]}><TryOn /></MemoryRouter>);

describe('try-on page', () => {
    const getUserMedia = jest.fn();

    beforeEach(() => {
        jest.spyOn(console, 'error').mockImplementation(() => { });
        HTMLCanvasElement.prototype.getContext = () => null;
        Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
        getUserMedia.mockRejectedValue(new Error('denied'));
        (getTryOnItems as jest.Mock).mockResolvedValue([]);
    });

    afterEach(() => jest.restoreAllMocks());

    it('starts by explaining and asking how to try', () => {
        renderPage('/try-on');

        expect(screen.getByRole('button', { name: 'Ver no meu pé' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Posicionar com o dedo' })).toBeInTheDocument();
        expect(getUserMedia).not.toHaveBeenCalled();
    });

    it('offers a photo when the camera is blocked', async () => {
        renderPage('/try-on');
        fireEvent.click(screen.getByRole('button', { name: 'Posicionar com o dedo' }));

        expect(await screen.findByText(/Não foi possível abrir a câmera/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Usar uma foto/ })).toBeInTheDocument();
    });

    it('falls back to the manual mode when live tracking fails', async () => {
        renderPage('/try-on?mode=live');

        expect(await screen.findByText(/A câmera ao vivo não funcionou/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Câmera ao vivo' })).toBeInTheDocument();
    });

    it('says so when the quote has no art', async () => {
        renderPage('/try-on?code=abc12&mode=manual');

        expect(await screen.findByText(/ainda não tem arte/)).toBeInTheDocument();
        await waitFor(() => expect(getTryOnItems).toHaveBeenCalledWith('abc12'));
    });
});
