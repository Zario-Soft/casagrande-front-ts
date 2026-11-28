import axios, { AxiosError, AxiosInstance } from "axios";
import { TRELLO_API_KEY, TRELLO_TOKEN } from "src/infrastructure/env"

export interface CardRequest {
    id?: string;
    name: string;
    desc: string;
    listId?: string;

}

const MAX_RETRIES = 3;
const RETRY_STATUSES = [429, 502, 503, 504];

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Retries only failures where Trello did not process the request: no response (network/timeout),
// rate limiting (429) or gateway/unavailable errors (502-504). 404 and other 4xx are never retried.
const shouldRetry = (error: AxiosError): boolean => {
    if (!error.response) return true;
    return RETRY_STATUSES.includes(error.response.status);
}

const createHttpClient = (): AxiosInstance => {
    const http = axios.create();

    http.interceptors.response.use(undefined, async (error: AxiosError) => {
        const config: any = error.config;
        if (!config || !shouldRetry(error)) throw error;

        const attempt: number = config.__retryCount ?? 0;
        if (attempt >= MAX_RETRIES) throw error;

        config.__retryCount = attempt + 1;
        await sleep(500 * Math.pow(2, attempt)); // 0.5s, 1s, 2s
        return http.request(config);
    });

    return http;
}

export class TrelloService {
    private readonly BASE_URL: string = 'https://api.trello.com/1';
    private readonly http: AxiosInstance = createHttpClient();

    async createCardAsync(card: CardRequest): Promise<string> {
        const response = await this.http.post(
            'cards',
            undefined,
            {
                baseURL: this.BASE_URL,
                timeout: 30000,
                responseType: 'json',
                params: {
                    ...this.getDefaultParams(),
                    'pos': 'top',
                    'name': card.name,
                    'idList': card.listId,
                    'desc': card.desc,
                },
            },
        );

        return response.data.id;
    }

    async addCardChecklistAsync(cardId: string, checklistItems: string): Promise<void> {
        //Create a checklist
        const { data } = await this.http.post(
            `cards/${cardId}/checklists`,
            undefined,
            {
                baseURL: this.BASE_URL,
                timeout: 30000,
                responseType: 'json',
                params: {
                    ...this.getDefaultParams(),
                    'pos': 'top',
                    'name': 'Checklist de testes'
                },
            },
        );

        //Create items on the checklist
        const checklistId = data.id;
        const arr = checklistItems.split(',');
        for (const index in arr) {
            await this.http.post(
                `checklists/${checklistId}/checkItems`,
                undefined,
                {
                    baseURL: this.BASE_URL,
                    timeout: 30000,
                    responseType: 'json',
                    params: {
                        ...this.getDefaultParams(),
                        'name': arr[index].trim(),
                        'pos': 'bottom'
                    }
                });
        }
    }

    async updateCardAsync(card: CardRequest): Promise<void> {
        if (!card.id) return;

        await this.http.put(
            `cards/${card.id}`,
            undefined,
            {
                baseURL: this.BASE_URL,
                timeout: 30000,
                responseType: 'json',
                params: {
                    ...this.getDefaultParams(),
                    'name': card.name,
                    'desc': card.desc,
                    'idList': card.listId,
                    'pos': 'top',
                    'closed': false
                },
            },
        );
    }

    async addAttachmentAsync(cardId: string, fileBase64: string, name: string, setCover: boolean = false): Promise<string> {
        let formData = new FormData();
        formData.append('file', this.dataURIToBlob(fileBase64), name);

        const { data } = await this.http.post(
            `cards/${cardId}/attachments`,
            formData,
            {
                headers: {
                    'Content-Type': 'multipart/form-data',
                },
                baseURL: this.BASE_URL,
                timeout: 30000,
                maxBodyLength: Infinity,
                maxContentLength: Infinity,
                responseType: 'json',
                maxRedirects: 0,
                params: {
                    ...this.getDefaultParams(),
                    'setCover': setCover,
                    'name': name,
                },
            },
        );

        return data.id;
    }

    async updateAttachmentAsync(cardId: string, fileBase64: string, name: string, setCover: boolean = false): Promise<void> {
        const attachments = await this.http.get(
            `cards/${cardId}/attachments`,
            {
                baseURL: this.BASE_URL,
                timeout: 30000,
                responseType: 'json',
                params: {
                    ...this.getDefaultParams()
                },
            },
        );

        if (attachments.data)
            attachments.data.forEach(async (attachment: { id: string }) => {
                await this.http.delete(
                    `cards/${cardId}/attachments/${attachment.id}`,
                    {
                        baseURL: this.BASE_URL,
                        timeout: 30000,
                        responseType: 'json',
                        params: {
                            ...this.getDefaultParams()
                        },
                    },
                );
            });


        await this.addAttachmentAsync(cardId, fileBase64, name, setCover);
    }

    private getDefaultParams() {
        return {
            'key': TRELLO_API_KEY,
            'token': TRELLO_TOKEN,
        }
    }

    private dataURIToBlob(imageBase64: string) {
        const splitDataURI = imageBase64.split(',')
        const byteString = splitDataURI[0].indexOf('base64') >= 0 ? atob(splitDataURI[1]) : decodeURI(splitDataURI[1])
        const mimeString = splitDataURI[0].split(':')[1].split(';')[0]

        const ia = new Uint8Array(byteString.length)
        for (let i = 0; i < byteString.length; i++)
            ia[i] = byteString.charCodeAt(i)

        return new Blob([ia], { type: mimeString })
    }
}
