import type { FormSchema } from '@mosaicoo/form-core';

/**
 * Schemas NATIVOS do case CRM Imobiliário — autorados aqui no host, sem
 * nenhuma funcionalidade específica dentro da biblioteca. Cada recurso usado
 * (máscara, cálculo, expressão, referência, wizard…) é genérico e serviria
 * igualmente a portos, saúde, educação ou qualquer outro domínio.
 */

export const SCHEMA_IMOVEL: FormSchema = {
  version: 1,
  title: 'Imóvel',
  settings: { clearOnHide: true },
  fields: [
    {
      kind: 'container', key: 'identificacao', type: 'panel', dataScope: 'inherit',
      label: 'Identificação',
      children: [
        {
          kind: 'container', key: 'cols1', type: 'columns', dataScope: 'inherit',
          children: [
            {
              kind: 'input', key: 'codigo', type: 'text', label: 'Código', dataType: 'string',
              validators: [{ type: 'required' }, { type: 'custom', name: 'codigoUnico' }],
              description: 'Único — validado contra o cadastro',
            },
            {
              kind: 'input', key: 'tipo', type: 'select', label: 'Tipo', dataType: 'string',
              validators: [{ type: 'required' }],
              options: [
                { label: 'Apartamento', value: 'apartamento' },
                { label: 'Casa', value: 'casa' },
                { label: 'Sala comercial', value: 'sala' },
                { label: 'Galpão', value: 'galpao' },
                { label: 'Terreno', value: 'terreno' },
              ],
            },
          ],
          columns: [
            { width: 5, children: [0] },
            { width: 7, children: [1] },
          ],
        },
        {
          kind: 'input', key: 'titulo', type: 'text', label: 'Título do anúncio',
          dataType: 'string', validators: [{ type: 'required' }, { type: 'minLength', value: 5 }],
        },
        { kind: 'input', key: 'endereco', type: 'text', label: 'Endereço', dataType: 'string' },
      ],
    },
    {
      kind: 'container', key: 'detalhes', type: 'panel', dataScope: 'inherit', label: 'Detalhes',
      children: [
        {
          kind: 'container', key: 'cols2', type: 'columns', dataScope: 'inherit',
          children: [
            {
              kind: 'input', key: 'area', type: 'number', label: 'Área', dataType: 'number',
              props: { suffix: 'm²' }, validators: [{ type: 'min', value: 1 }],
            },
            { kind: 'input', key: 'quartos', type: 'number', label: 'Quartos', dataType: 'number' },
            { kind: 'input', key: 'vagas', type: 'number', label: 'Vagas', dataType: 'number' },
          ],
          columns: [
            { width: 4, children: [0] },
            { width: 4, children: [1] },
            { width: 4, children: [2] },
          ],
        },
        {
          kind: 'input', key: 'valor', type: 'currency', label: 'Valor pedido',
          dataType: 'number', props: { prefix: 'R$' },
          validators: [{ type: 'required' }, { type: 'min', value: 1 }],
        },
        {
          kind: 'input', key: 'status', type: 'radio', label: 'Situação', dataType: 'string',
          defaultValue: 'disponivel',
          options: [
            { label: 'Disponível', value: 'disponivel' },
            { label: 'Reservado', value: 'reservado' },
            { label: 'Vendido', value: 'vendido' },
          ],
        },
        {
          kind: 'input', key: 'caracteristicas', type: 'tags', label: 'Características',
          dataType: 'array', placeholder: 'piscina, varanda…',
        },
        { kind: 'input', key: 'fotos', type: 'file', label: 'Fotos', dataType: 'array' },
        { kind: 'input', key: 'descricao', type: 'textarea', label: 'Descrição', dataType: 'string' },
      ],
    },
    { kind: 'static', key: 'salvar', type: 'button', label: 'Salvar imóvel', props: { action: 'submit' } },
  ],
};

export const SCHEMA_LEAD: FormSchema = {
  version: 1,
  title: 'Lead',
  settings: { clearOnHide: true },
  fields: [
    {
      kind: 'container', key: 'dados', type: 'panel', dataScope: 'inherit', label: 'Contato',
      children: [
        {
          kind: 'input', key: 'nome', type: 'text', label: 'Nome completo', dataType: 'string',
          validators: [{ type: 'required' }, { type: 'minLength', value: 3 }],
        },
        {
          kind: 'container', key: 'colsDoc', type: 'columns', dataScope: 'inherit',
          children: [
            {
              kind: 'input', key: 'cpf', type: 'text', label: 'CPF', dataType: 'string',
              format: { mask: '000.000.000-00' },
              validators: [{ type: 'required' }, { type: 'minLength', value: 11 }],
            },
            {
              kind: 'input', key: 'telefone', type: 'phone', label: 'Telefone', dataType: 'string',
              format: { mask: '(00) 00000-0000' },
            },
          ],
          columns: [
            { width: 6, children: [0] },
            { width: 6, children: [1] },
          ],
        },
        {
          kind: 'input', key: 'email', type: 'email', label: 'E-mail', dataType: 'string',
          validators: [{ type: 'required' }, { type: 'email' }],
        },
      ],
    },
    {
      kind: 'container', key: 'interesse', type: 'panel', dataScope: 'inherit', label: 'Interesse',
      children: [
        {
          kind: 'input', key: 'origem', type: 'select', label: 'Origem', dataType: 'string',
          options: [
            { label: 'Portal', value: 'portal' },
            { label: 'Indicação', value: 'indicacao' },
            { label: 'Plantão', value: 'plantao' },
            { label: 'Redes sociais', value: 'social' },
          ],
        },
        {
          kind: 'input', key: 'imovelInteresse', type: 'reference', label: 'Imóvel de interesse',
          dataType: 'string', placeholder: 'Busque pelo título…',
          optionsSource: { type: 'provider', name: 'imoveis' },
        },
        {
          kind: 'input', key: 'faixa', type: 'currency', label: 'Orçamento até',
          dataType: 'number', props: { prefix: 'R$' },
        },
        { kind: 'input', key: 'observacoes', type: 'textarea', label: 'Observações', dataType: 'string' },
      ],
    },
    {
      kind: 'input', key: 'lgpd', type: 'checkbox', dataType: 'boolean',
      label: 'Autorizo o contato e o tratamento dos meus dados (LGPD)',
      validators: [{ type: 'required' }],
    },
    { kind: 'static', key: 'salvar', type: 'button', label: 'Salvar lead', props: { action: 'submit' } },
  ],
};

export const SCHEMA_PROPOSTA: FormSchema = {
  version: 1,
  title: 'Proposta',
  settings: { display: 'wizard', clearOnHide: true },
  fields: [
    {
      kind: 'container', key: 'identificacao', type: 'panel', dataScope: 'inherit',
      label: 'Identificação',
      children: [
        {
          kind: 'input', key: 'codigo', type: 'text', label: 'Código da proposta',
          dataType: 'string',
          validators: [{ type: 'required' }, { type: 'custom', name: 'codigoUnico' }],
        },
        {
          kind: 'input', key: 'cliente', type: 'reference', label: 'Cliente (lead)',
          dataType: 'string', placeholder: 'Busque pelo nome…',
          optionsSource: { type: 'provider', name: 'leads' },
          validators: [{ type: 'required' }],
        },
        {
          kind: 'input', key: 'imovel', type: 'reference', label: 'Imóvel',
          dataType: 'string', placeholder: 'Busque pelo título…',
          optionsSource: { type: 'provider', name: 'imoveis' },
          validators: [{ type: 'required' }],
        },
      ],
    },
    {
      kind: 'container', key: 'valores', type: 'panel', dataScope: 'inherit', label: 'Valores',
      children: [
        {
          kind: 'input', key: 'entrada', type: 'currency', label: 'Entrada',
          dataType: 'number', props: { prefix: 'R$' }, defaultValue: 0,
        },
        {
          kind: 'container', key: 'parcelas', type: 'datagrid', dataScope: 'array',
          label: 'Condições de pagamento',
          children: [
            {
              kind: 'input', key: 'descricao', type: 'select', label: 'Tipo', dataType: 'string',
              options: [
                { label: 'Financiamento', value: 'financiamento' },
                { label: 'FGTS', value: 'fgts' },
                { label: 'Parcelas diretas', value: 'direto' },
              ],
            },
            { kind: 'input', key: 'qtd', type: 'number', label: 'Qtd', dataType: 'number', defaultValue: 1 },
            {
              kind: 'input', key: 'valorParcela', type: 'currency', label: 'Valor',
              dataType: 'number', props: { prefix: 'R$' },
            },
            {
              kind: 'input', key: 'subtotal', type: 'currency', label: 'Subtotal',
              dataType: 'number', calculate: 'qtd * valorParcela', props: { prefix: 'R$' },
            },
          ],
        },
        {
          kind: 'input', key: 'total', type: 'currency', label: 'Total da proposta',
          dataType: 'number', calculate: 'entrada + sum(parcelas.*.subtotal)',
          props: { prefix: 'R$' },
        },
        {
          kind: 'input', key: 'justificativa', type: 'textarea',
          label: 'Justificativa (propostas acima de R$ 1.000.000)', dataType: 'string',
          conditional: { show: true, expression: 'total > 1000000' },
          validators: [{ type: 'required' }],
        },
      ],
    },
    {
      kind: 'container', key: 'confirmacao', type: 'panel', dataScope: 'inherit',
      label: 'Confirmação',
      children: [
        { kind: 'input', key: 'condicoes', type: 'textarea', label: 'Condições adicionais', dataType: 'string' },
        { kind: 'input', key: 'anexos', type: 'file', label: 'Documentos', dataType: 'array' },
        {
          kind: 'input', key: 'aceite', type: 'checkbox', dataType: 'boolean',
          label: 'Confirmo que os dados da proposta foram revisados',
          validators: [{ type: 'required' }],
        },
      ],
    },
  ],
};

export interface CrmEntity {
  id: string;
  titulo: string;
  schema: FormSchema;
  /** Colunas da listagem (paths do dado). */
  colunas: Array<{ path: string; label: string }>;
  /** Campo usado como rótulo em referências. */
  rotulo: string;
}

export const ENTIDADES: CrmEntity[] = [
  {
    id: 'imoveis', titulo: 'Imóveis', schema: SCHEMA_IMOVEL, rotulo: 'titulo',
    colunas: [
      { path: 'codigo', label: 'Código' },
      { path: 'titulo', label: 'Título' },
      { path: 'tipo', label: 'Tipo' },
      { path: 'valor', label: 'Valor (R$)' },
      { path: 'status', label: 'Situação' },
    ],
  },
  {
    id: 'leads', titulo: 'Leads', schema: SCHEMA_LEAD, rotulo: 'nome',
    colunas: [
      { path: 'nome', label: 'Nome' },
      { path: 'email', label: 'E-mail' },
      { path: 'telefone', label: 'Telefone' },
      { path: 'origem', label: 'Origem' },
    ],
  },
  {
    id: 'propostas', titulo: 'Propostas', schema: SCHEMA_PROPOSTA, rotulo: 'codigo',
    colunas: [
      { path: 'codigo', label: 'Código' },
      { path: 'cliente', label: 'Cliente' },
      { path: 'imovel', label: 'Imóvel' },
      { path: 'total', label: 'Total (R$)' },
    ],
  },
];
