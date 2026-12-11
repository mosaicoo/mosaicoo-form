import { bootstrapApplication } from '@angular/platform-browser';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideMosaicooForm } from '@mosaicoo/form-angular';
import { provideMaterialForms } from '@mosaicoo/form-angular/material';
import { AppComponent } from './app/app.component';

bootstrapApplication(AppComponent, {
  providers: [
    provideZonelessChangeDetection(),
    // Material Design 3 fields replace the built-in controls; the engine,
    // validation, conditions and calculations are unchanged.
    provideMaterialForms(),
    // Host-owned upload, simulated here (name and a local URL). A real
    // application would call its own authenticated file service.
    provideMosaicooForm({
      uploadFiles: async (file) => ({
        name: file.name,
        size: file.size,
        url: `local://uploads/${file.name}`,
      }),
    }),
  ],
}).catch((err) => console.error(err));
