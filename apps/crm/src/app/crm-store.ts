import { Injectable } from '@angular/core';
import type { FormSchema, SchemaStore } from '@mosaicoo/form-core';
import { migrateSchema } from '@mosaicoo/form-core';

/**
 * Host persistence in localStorage. The library imposes no storage: records,
 * drafts and customized form definitions belong to the application. This
 * store also implements the core `SchemaStore` contract.
 */

export interface CrmRecord {
  id: string;
  [key: string]: unknown;
}

@Injectable({ providedIn: 'root' })
export class CrmStore implements SchemaStore {
  // -- records --------------------------------------------------------------

  records(entity: string): CrmRecord[] {
    return this.read<CrmRecord[]>(`crm-data-${entity}`) ?? [];
  }

  upsert(entity: string, record: CrmRecord): void {
    const all = this.records(entity);
    const index = all.findIndex((r) => r.id === record.id);
    if (index >= 0) all[index] = record;
    else all.push(record);
    this.write(`crm-data-${entity}`, all);
  }

  remove(entity: string, id: string): void {
    this.write(`crm-data-${entity}`, this.records(entity).filter((r) => r.id !== id));
  }

  // -- drafts ---------------------------------------------------------------

  saveDraft(entity: string, data: Record<string, unknown>): void {
    this.write(`crm-draft-${entity}`, data);
  }

  loadDraft(entity: string): Record<string, unknown> | null {
    return this.read<Record<string, unknown>>(`crm-draft-${entity}`);
  }

  clearDraft(entity: string): void {
    localStorage.removeItem(`crm-draft-${entity}`);
  }

  hasDraft(entity: string): boolean {
    return localStorage.getItem(`crm-draft-${entity}`) !== null;
  }

  // -- SchemaStore (definitions customized in the designer) ----------------

  async load(id: string): Promise<FormSchema> {
    const stored = this.read<FormSchema>(`crm-schema-${id}`);
    if (!stored) throw new Error(`schema ${id} has not been customized`);
    return migrateSchema(stored).schema;
  }

  async save(id: string, schema: FormSchema): Promise<void> {
    this.write(`crm-schema-${id}`, schema);
  }

  /** Customized definition, if any; otherwise the default schema applies. */
  customSchema(id: string): FormSchema | null {
    const stored = this.read<FormSchema>(`crm-schema-${id}`);
    return stored ? migrateSchema(stored).schema : null;
  }

  resetSchema(id: string): void {
    localStorage.removeItem(`crm-schema-${id}`);
  }

  // -- internals ------------------------------------------------------------

  private read<T>(key: string): T | null {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  private write(key: string, value: unknown): void {
    localStorage.setItem(key, JSON.stringify(value));
  }
}
