import { bootstrapApplication } from '@angular/platform-browser';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideMosaicooForm } from '@mosaicoo/form-angular';
import { AppComponent } from './app/app.component';
import { TagsFieldComponent } from './app/tags-field.component';
import { KanbanFieldComponent } from './app/kanban-field.component';

bootstrapApplication(AppComponent, {
  providers: [
    provideZonelessChangeDetection(),
    // Host field types registered through dependency injection; the library
    // knows none of them.
    provideMosaicooForm({
      components: {
        tags: TagsFieldComponent,
        kanban: KanbanFieldComponent,
      },
    }),
  ],
}).catch((err) => console.error(err));
