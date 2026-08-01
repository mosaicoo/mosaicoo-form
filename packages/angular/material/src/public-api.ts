/*
 * Material adapter entry point (`@mosaicoo/form-angular/material`).
 *
 * Optional: requires the host to install @angular/material (optional peer).
 * Registers Material Design 3 field components over the runtime's registry —
 * unmapped types keep the built-in accessible renderers. The host's Material
 * theme (M3 tokens) drives all styling.
 */
import { type EnvironmentProviders } from '@angular/core';
import { provideMosaicooForm, type FieldComponentMap } from '@mosaicoo/form-angular';
import {
  MatCheckboxFieldComponent,
  MatRadioFieldComponent,
  MatSelectFieldComponent,
  MatTextFieldComponent,
} from './material-fields.js';

export {
  MatCheckboxFieldComponent,
  MatRadioFieldComponent,
  MatSelectFieldComponent,
  MatTextFieldComponent,
};

/** Field types rendered with Material components (others stay built-in). */
export const MATERIAL_FIELD_COMPONENTS: FieldComponentMap = {
  text: MatTextFieldComponent,
  textarea: MatTextFieldComponent,
  number: MatTextFieldComponent,
  currency: MatTextFieldComponent,
  email: MatTextFieldComponent,
  password: MatTextFieldComponent,
  phone: MatTextFieldComponent,
  url: MatTextFieldComponent,
  time: MatTextFieldComponent,
  datetime: MatTextFieldComponent,
  day: MatTextFieldComponent,
  select: MatSelectFieldComponent,
  checkbox: MatCheckboxFieldComponent,
  radio: MatRadioFieldComponent,
};

/**
 * Registers the Material field set:
 *
 * ```ts
 * bootstrapApplication(App, {
 *   providers: [provideMaterialForms()],
 * });
 * ```
 *
 * Composable: later `provideMosaicooForm({components})` calls can override
 * individual types (host-specific fields win).
 */
export function provideMaterialForms(): EnvironmentProviders {
  return provideMosaicooForm({ components: MATERIAL_FIELD_COMPONENTS });
}
