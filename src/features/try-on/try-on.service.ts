import axios from 'axios';
import { API_URL } from 'src/infrastructure/env';

export interface TryOnItem {
    id: number,
    produto: string,
    cor: string,
    genero: string,
    /** which photos the item has (1 and/or 2) */
    fotos: number[],
}

// Public page: plain axios on purpose, `HttpClient` sends the session and redirects on 401.
const options = { baseURL: API_URL, timeout: 30_000 };

export async function getTryOnItems(code: string): Promise<TryOnItem[]> {
    const { data } = await axios.get(`try-on/${encodeURIComponent(code)}`, options);

    return Array.isArray(data) ? data : [];
}

export async function getTryOnPhoto(code: string, itemId: number, photo: number): Promise<Blob> {
    const { data } = await axios.get(`try-on/${encodeURIComponent(code)}/${itemId}/${photo}`, {
        ...options,
        responseType: 'blob',
    });

    return data;
}
