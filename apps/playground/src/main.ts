import { bootstrapApplication } from '@angular/platform-browser';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideMosaicooForm } from '@mosaicoo/form-angular';
import { AppComponent } from './app/app.component';
import { TagsFieldComponent } from './app/tags-field.component';
import { KanbanFieldComponent } from './app/kanban-field.component';

bootstrapApplication(AppComponent, {
  providers: [
    provideZonelessChangeDetection(),
    // Extensões do host: componentes custom registrados por DI — a lib não
    // conhece nenhum deles. `kanban` prova que um componente externo rico
    // (um quadro, um mapa, um editor) vira campo do formulário.
    provideMosaicooForm({
      components: {
        tags: TagsFieldComponent,
        kanban: KanbanFieldComponent,
      },
    }),
  ],
}).catch((err) => console.error(err));
