// Alle Seiten der Anwendung. Neues Modul: Datei in views/ anlegen (exportiert routes und trägt
// seinen Pfad in readyPaths ein) und hier aufnehmen.
import { routes as projects } from './views/projects.mjs';
import { routes as settings } from './views/settings.mjs';
import { routes as charter } from './views/charter.mjs';
import { routes as stakeholders } from './views/stakeholders.mjs';

export const moduleRoutes = [...projects, ...settings, ...charter, ...stakeholders];
