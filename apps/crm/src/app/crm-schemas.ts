import type { FormSchema } from '@mosaicoo/form-core';

/**
 * Native schemas of the CRM example, authored in the application. Every
 * feature they use (masks, calculations, expressions, references, wizard
 * mode) is generic: the library has no knowledge of this domain.
 */

export const PROPERTY_SCHEMA: FormSchema = {
  version: 1,
  title: 'Property',
  settings: { clearOnHide: true },
  fields: [
    {
      kind: 'container', key: 'identification', type: 'panel', dataScope: 'inherit',
      label: 'Identification',
      children: [
        {
          kind: 'container', key: 'cols1', type: 'columns', dataScope: 'inherit',
          children: [
            {
              kind: 'input', key: 'code', type: 'text', label: 'Code', dataType: 'string',
              validators: [{ type: 'required' }, { type: 'custom', name: 'uniqueCode' }],
              description: 'Unique, checked against the existing records',
            },
            {
              kind: 'input', key: 'category', type: 'select', label: 'Category', dataType: 'string',
              validators: [{ type: 'required' }],
              options: [
                { label: 'Apartment', value: 'apartment' },
                { label: 'House', value: 'house' },
                { label: 'Office', value: 'office' },
                { label: 'Warehouse', value: 'warehouse' },
                { label: 'Land', value: 'land' },
              ],
            },
          ],
          columns: [
            { width: 5, children: [0] },
            { width: 7, children: [1] },
          ],
        },
        {
          kind: 'input', key: 'title', type: 'text', label: 'Listing title',
          dataType: 'string', validators: [{ type: 'required' }, { type: 'minLength', value: 5 }],
        },
        { kind: 'input', key: 'address', type: 'text', label: 'Address', dataType: 'string' },
      ],
    },
    {
      kind: 'container', key: 'details', type: 'panel', dataScope: 'inherit', label: 'Details',
      children: [
        {
          kind: 'container', key: 'cols2', type: 'columns', dataScope: 'inherit',
          children: [
            {
              kind: 'input', key: 'area', type: 'number', label: 'Area', dataType: 'number',
              props: { suffix: 'm²' }, validators: [{ type: 'min', value: 1 }],
            },
            { kind: 'input', key: 'bedrooms', type: 'number', label: 'Bedrooms', dataType: 'number' },
            { kind: 'input', key: 'parking', type: 'number', label: 'Parking spaces', dataType: 'number' },
          ],
          columns: [
            { width: 4, children: [0] },
            { width: 4, children: [1] },
            { width: 4, children: [2] },
          ],
        },
        {
          kind: 'input', key: 'price', type: 'currency', label: 'Asking price',
          dataType: 'number', props: { prefix: '$' },
          validators: [{ type: 'required' }, { type: 'min', value: 1 }],
        },
        {
          kind: 'input', key: 'status', type: 'radio', label: 'Status', dataType: 'string',
          defaultValue: 'available',
          options: [
            { label: 'Available', value: 'available' },
            { label: 'Reserved', value: 'reserved' },
            { label: 'Sold', value: 'sold' },
          ],
        },
        {
          kind: 'input', key: 'features', type: 'tags', label: 'Features',
          dataType: 'array', placeholder: 'pool, balcony…',
        },
        { kind: 'input', key: 'photos', type: 'file', label: 'Photos', dataType: 'array' },
        { kind: 'input', key: 'description', type: 'textarea', label: 'Description', dataType: 'string' },
      ],
    },
    { kind: 'static', key: 'save', type: 'button', label: 'Save property', props: { action: 'submit' } },
  ],
};

export const LEAD_SCHEMA: FormSchema = {
  version: 1,
  title: 'Lead',
  settings: { clearOnHide: true },
  fields: [
    {
      kind: 'container', key: 'contact', type: 'panel', dataScope: 'inherit', label: 'Contact',
      children: [
        {
          kind: 'input', key: 'name', type: 'text', label: 'Full name', dataType: 'string',
          validators: [{ type: 'required' }, { type: 'minLength', value: 3 }],
        },
        {
          kind: 'container', key: 'colsDoc', type: 'columns', dataScope: 'inherit',
          children: [
            {
              kind: 'input', key: 'taxId', type: 'text', label: 'Tax ID', dataType: 'string',
              format: { mask: '000-00-0000' },
              validators: [{ type: 'required' }, { type: 'minLength', value: 9 }],
            },
            {
              kind: 'input', key: 'phone', type: 'phone', label: 'Phone', dataType: 'string',
              format: { mask: '(000) 000-0000' },
            },
          ],
          columns: [
            { width: 6, children: [0] },
            { width: 6, children: [1] },
          ],
        },
        {
          kind: 'input', key: 'email', type: 'email', label: 'Email', dataType: 'string',
          validators: [{ type: 'required' }, { type: 'email' }],
        },
      ],
    },
    {
      kind: 'container', key: 'interest', type: 'panel', dataScope: 'inherit', label: 'Interest',
      children: [
        {
          kind: 'input', key: 'source', type: 'select', label: 'Source', dataType: 'string',
          options: [
            { label: 'Listing website', value: 'website' },
            { label: 'Referral', value: 'referral' },
            { label: 'Open house', value: 'open-house' },
            { label: 'Social media', value: 'social' },
          ],
        },
        {
          kind: 'input', key: 'propertyOfInterest', type: 'reference', label: 'Property of interest',
          dataType: 'string', placeholder: 'Search by title…',
          optionsSource: { type: 'provider', name: 'properties' },
        },
        {
          kind: 'input', key: 'budget', type: 'currency', label: 'Budget up to',
          dataType: 'number', props: { prefix: '$' },
        },
        { kind: 'input', key: 'notes', type: 'textarea', label: 'Notes', dataType: 'string' },
      ],
    },
    {
      kind: 'input', key: 'consent', type: 'checkbox', dataType: 'boolean',
      label: 'I agree to be contacted and to the processing of my personal data',
      validators: [{ type: 'required' }],
    },
    { kind: 'static', key: 'save', type: 'button', label: 'Save lead', props: { action: 'submit' } },
  ],
};

export const PROPOSAL_SCHEMA: FormSchema = {
  version: 1,
  title: 'Proposal',
  settings: { display: 'wizard', clearOnHide: true },
  fields: [
    {
      kind: 'container', key: 'identification', type: 'panel', dataScope: 'inherit',
      label: 'Identification',
      children: [
        {
          kind: 'input', key: 'code', type: 'text', label: 'Proposal code',
          dataType: 'string',
          validators: [{ type: 'required' }, { type: 'custom', name: 'uniqueCode' }],
        },
        {
          kind: 'input', key: 'customer', type: 'reference', label: 'Customer (lead)',
          dataType: 'string', placeholder: 'Search by name…',
          optionsSource: { type: 'provider', name: 'leads' },
          validators: [{ type: 'required' }],
        },
        {
          kind: 'input', key: 'property', type: 'reference', label: 'Property',
          dataType: 'string', placeholder: 'Search by title…',
          optionsSource: { type: 'provider', name: 'properties' },
          validators: [{ type: 'required' }],
        },
      ],
    },
    {
      kind: 'container', key: 'amounts', type: 'panel', dataScope: 'inherit', label: 'Amounts',
      children: [
        {
          kind: 'input', key: 'downPayment', type: 'currency', label: 'Down payment',
          dataType: 'number', props: { prefix: '$' }, defaultValue: 0,
        },
        {
          kind: 'container', key: 'installments', type: 'datagrid', dataScope: 'array',
          label: 'Payment terms',
          children: [
            {
              kind: 'input', key: 'method', type: 'select', label: 'Method', dataType: 'string',
              options: [
                { label: 'Mortgage', value: 'mortgage' },
                { label: 'Cash', value: 'cash' },
                { label: 'Direct installments', value: 'direct' },
              ],
            },
            { kind: 'input', key: 'qty', type: 'number', label: 'Qty', dataType: 'number', defaultValue: 1 },
            {
              kind: 'input', key: 'amount', type: 'currency', label: 'Amount',
              dataType: 'number', props: { prefix: '$' },
            },
            {
              kind: 'input', key: 'subtotal', type: 'currency', label: 'Subtotal',
              dataType: 'number', calculate: 'qty * amount', props: { prefix: '$' },
            },
          ],
        },
        {
          kind: 'input', key: 'total', type: 'currency', label: 'Proposal total',
          dataType: 'number', calculate: 'downPayment + sum(installments.*.subtotal)',
          props: { prefix: '$' },
        },
        {
          kind: 'input', key: 'justification', type: 'textarea',
          label: 'Justification (proposals above $1,000,000)', dataType: 'string',
          conditional: { show: true, expression: 'total > 1000000' },
          validators: [{ type: 'required' }],
        },
      ],
    },
    {
      kind: 'container', key: 'confirmation', type: 'panel', dataScope: 'inherit',
      label: 'Confirmation',
      children: [
        { kind: 'input', key: 'terms', type: 'textarea', label: 'Additional terms', dataType: 'string' },
        { kind: 'input', key: 'attachments', type: 'file', label: 'Documents', dataType: 'array' },
        {
          kind: 'input', key: 'reviewed', type: 'checkbox', dataType: 'boolean',
          label: 'I confirm the proposal details have been reviewed',
          validators: [{ type: 'required' }],
        },
      ],
    },
  ],
};

export interface CrmEntity {
  id: string;
  title: string;
  schema: FormSchema;
  /** Listing columns (data paths). */
  columns: Array<{ path: string; label: string }>;
  /** Data path used as the label when another record references this one. */
  labelPath: string;
}

export const ENTITIES: CrmEntity[] = [
  {
    id: 'properties', title: 'Properties', schema: PROPERTY_SCHEMA, labelPath: 'title',
    columns: [
      { path: 'code', label: 'Code' },
      { path: 'title', label: 'Title' },
      { path: 'category', label: 'Category' },
      { path: 'price', label: 'Price ($)' },
      { path: 'status', label: 'Status' },
    ],
  },
  {
    id: 'leads', title: 'Leads', schema: LEAD_SCHEMA, labelPath: 'name',
    columns: [
      { path: 'name', label: 'Name' },
      { path: 'email', label: 'Email' },
      { path: 'phone', label: 'Phone' },
      { path: 'source', label: 'Source' },
    ],
  },
  {
    id: 'proposals', title: 'Proposals', schema: PROPOSAL_SCHEMA, labelPath: 'code',
    columns: [
      { path: 'code', label: 'Code' },
      { path: 'customer', label: 'Customer' },
      { path: 'property', label: 'Property' },
      { path: 'total', label: 'Total ($)' },
    ],
  },
];
