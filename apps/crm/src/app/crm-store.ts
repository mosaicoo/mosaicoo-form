import { Injectable } from '@angular/core';
import type { FormSchema, SchemaStore } from '@mosaicoo/form-core';
import { migrateSchema } from '@mosaicoo/form-core';

/**
 * Persistência do HOST (localStorage) — demonstra que a biblioteca não impõe
 * armazenamento: registros, rascunhos e definições de formulário são
 * responsabilidade da aplicação. `LocalSchemaStore` implementa o contrato
 * `SchemaStore` do core.
 */

export interface CrmRecord {
  id: string;
  [key: string]: unknown;
}

@Injectable({ providedIn: 'root' })
export class CrmStore implements SchemaStore {
  // -- registros ------------------------------------------------------------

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

  // -- rascunhos ------------------------------------------------------------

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

  // -- SchemaStore (definições customizadas via Designer) -------------------

  async load(id: string): Promise<FormSchema> {
    const stored = this.read<FormSchema>(`crm-schema-${id}`);
    if (!stored) throw new Error(`schema ${id} não customizado`);
    return migrateSchema(stored).schema;
  }

  async save(id: string, schema: FormSchema): Promise<void> {
    this.write(`crm-schema-${id}`, schema);
  }

  /** Versão customizada, se existir (senão o host usa o schema padrão). */
  customSchema(id: string): FormSchema | null {
    const stored = this.read<FormSchema>(`crm-schema-${id}`);
    return stored ? migrateSchema(stored).schema : null;
  }

  resetSchema(id: string): void {
    localStorage.removeItem(`crm-schema-${id}`);
  }

  // -- internos -------------------------------------------------------------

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
