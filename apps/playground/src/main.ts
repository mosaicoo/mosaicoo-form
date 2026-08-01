import { bootstrapApplication } from '@angular/platform-browser';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideMosaicooForm } from '@mosaicoo/form-angular';
import { AppComponent } from './app/app.component';
import { TagsFieldComponent } from './app/tags-field.component';

bootstrapApplication(AppComponent, {
  providers: [
    provideZonelessChangeDetection(),
    // Extensões do host: componente custom p/ o tipo `tags` (registry) —
    // a lib não conhece este componente; ele chega por DI.
    provideMosaicooForm({
      components: { tags: TagsFieldComponent },
    }),
  ],
}).catch((err) => console.error(err));
