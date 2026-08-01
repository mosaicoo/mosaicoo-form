import { bootstrapApplication } from '@angular/platform-browser';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideMosaicooForm } from '@mosaicoo/form-angular';
import { provideMaterialForms } from '@mosaicoo/form-angular/material';
import { AppComponent } from './app/app.component';

bootstrapApplication(AppComponent, {
  providers: [
    provideZonelessChangeDetection(),
    // Adapter Material/M3: troca os controles nativos pelos componentes
    // Material sem tocar em engine, validação, condicionais ou cálculos.
    provideMaterialForms(),
    // Upload do HOST: aqui apenas simulado (nome + url local); numa app real
    // seria o serviço de arquivos autenticado da plataforma.
    provideMosaicooForm({
      uploadFiles: async (file) => ({
        name: file.name,
        size: file.size,
        url: `local://uploads/${file.name}`,
      }),
    }),
  ],
}).catch((err) => console.error(err));
