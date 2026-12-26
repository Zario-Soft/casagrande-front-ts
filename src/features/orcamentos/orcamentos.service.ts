import { formatDate } from 'src/infrastructure/helpers';
import { HttpClient } from '../../infrastructure/httpclient.component';
import { OrcamentoGetAllResponse, StatusOrcamentoOptions, OrcamentoPaging, OrcamentoProdutoResponse, OrcamentoUpsertRequest, OrcamentoGrid, OrcamentoLookupItem, OrcamentoProdutoDTO, SendToTrelloRequest, SendToTrelloResponse } from './orcamentos.contracts';
import { ClienteExternalResponse } from '../clientes/clientes.contracts';
import { trySplitEndereco } from '../clientes/clientes-common';

export class OrcamentosService {
    private readonly request: HttpClient;
    private readonly BASE_URL: string = 'orcamento';

    constructor() {
        this.request = new HttpClient();
    }

    public async getAllAprovados(): Promise<OrcamentoLookupItem[]> {
        const { data } = await this.request.get(`${this.BASE_URL}/aprovado`);

        return data;
    }

    public async getById(orcamentoId: number): Promise<OrcamentoGrid> {
        const { data } = await this.request.get(`${this.BASE_URL}/${orcamentoId}`);

        return data;
    }

    public async getByCode(code: string): Promise<ClienteExternalResponse> {
        let { data } = await this.request.get(`${this.BASE_URL}-code/${code}`);

        if (data) {
            let endereco = trySplitEndereco(data.endereco);
            data = { ...data, ...endereco }
        }

        return data;
    }

    public async getAll<T>(filter?: OrcamentoPaging): Promise<T[]> {
        const { data } = filter
            ? await this.request.get(`${this.BASE_URL}${filter.stringify()}`)
            : await this.request.get(this.BASE_URL);

        return this.mapToResponse<T>(data);
    }

    private mapToResponse<T>(data: any): T[] {
        if (data && data.length) {
            const result = data
                .sort((a: OrcamentoGetAllResponse, b: OrcamentoGetAllResponse) => (a.orcamento.id > b.orcamento.id) ? -1 : ((b.orcamento.id > a.orcamento.id) ? 1 : 0))
                .map((o: OrcamentoGetAllResponse) => {
                    const statusdescricao = StatusOrcamentoOptions.find(s => s.index === o.orcamento.status)!.status;

                    return {
                        id: o.orcamento.id,
                        clienteid: o.orcamento.clienteid,
                        clientenome: o.clientenome,
                        clienteresponsavel: o.clienteresponsavel,
                        dataorcamento: formatDate(o.orcamento.dataorcamento),
                        dataenvioteste: o.orcamento.dataenvioteste,
                        observacao: o.orcamento.observacao,
                        statusdescricao: statusdescricao,
                        status: o.orcamento.status,
                        frete: o.orcamento.frete,
                        valortotal: o.orcamento.valortotal,
                    };
                });
            return result;
        }

        return [];
    }



    public async getAllOrcamentoProdutos(orcamentoId: number): Promise<OrcamentoProdutoResponse[]> {
        const { data } = await this.request.get(`${this.BASE_URL}/${orcamentoId}/produto`);

        return data.produtos as OrcamentoProdutoResponse[];
    }

    public async new(request: OrcamentoUpsertRequest): Promise<any> {
        await this.request.post(`${this.BASE_URL}`,
            request, {
            maxBodyLength: Infinity,
            maxContentLength: Infinity,
            maxRedirects: 0,
            timeout: 60000
        });
    }

    public async edit(request: OrcamentoUpsertRequest): Promise<any> {
        await this.request.put(
            `${this.BASE_URL}/${request.orcamento.id}`,
            request, {
            maxBodyLength: Infinity,
            maxContentLength: Infinity,
            maxRedirects: 0,
            timeout: 60000
        });
    }

    public async editProduto(orcamentoId: number, request: OrcamentoProdutoDTO): Promise<any> {
        await this.request.put(
            `${this.BASE_URL}/${orcamentoId}/produto`,
            {
                produto: request
            }, {
            maxBodyLength: Infinity,
            maxContentLength: Infinity,
            maxRedirects: 0
        });
    }

    public async editObservacao(request: { id: number, observacao: string }): Promise<any> {
        await this.request.patch(`${this.BASE_URL}/${request.id}`, { observacao: request.observacao });
    }

    /** Creates or updates the product's Trello card. Resolves with `null` when the API is still sending. */
    public async sendToTrello(orcamentoId: number, produtoId: number, request: SendToTrelloRequest): Promise<SendToTrelloResponse | null> {
        const { status, data } = await this.request.post(
            `${this.BASE_URL}/${orcamentoId}/produto/${produtoId}/trello`,
            request, {
            maxBodyLength: Infinity,
            maxContentLength: Infinity,
            maxRedirects: 0
        });

        return status === 202 ? null : data;
    }

    public async addCode(request: { id: number, code: string }): Promise<any> {
        await this.request.patch(`${this.BASE_URL}-code/${request.id}`, { codigo: request.code });
    }

    public async delete(id: number): Promise<void> {
        await this.request.delete(`${this.BASE_URL}/${id}`);
    }
}

export default OrcamentosService;