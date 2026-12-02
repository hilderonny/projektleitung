// Alle Seiten der Anwendung. Neues Modul: Datei in views/ anlegen (exportiert routes und trägt
// seinen Pfad in readyPaths ein) und hier aufnehmen.
import { routes as projects } from './views/projects.mjs';
import { routes as settings } from './views/settings.mjs';
import { routes as charter } from './views/charter.mjs';
import { routes as stakeholders } from './views/stakeholders.mjs';
import { routes as workpackages } from './views/workpackages.mjs';
import { routes as raci } from './views/raci.mjs';
import { routes as milestones } from './views/milestones.mjs';
import { routes as tasks } from './views/tasks.mjs';
import { routes as raid } from './views/raid.mjs';
import { routes as decisions } from './views/decisions.mjs';
import { routes as changes } from './views/changes.mjs';
import { routes as suppliers } from './views/suppliers.mjs';
import { routes as interfaces } from './views/interfaces.mjs';
import { routes as glossary } from './views/glossary.mjs';
import { routes as lessons } from './views/lessons.mjs';
import { routes as diary } from './views/diary.mjs';
import { routes as comm } from './views/comm.mjs';
import { routes as meetings } from './views/meetings.mjs';
import { routes as acceptances } from './views/acceptances.mjs';
import { routes as cockpit } from './views/cockpit.mjs';
import { routes as headsup } from './views/headsup.mjs';
import { routes as statusreports } from './views/statusreports.mjs';
import { routes as review } from './views/review.mjs';
import { routes as handover } from './views/handover.mjs';
import { routes as timeline } from './views/timeline.mjs';
import { routes as search } from './views/search.mjs';
import { routes as help } from './views/help.mjs';

export const moduleRoutes = [
  ...cockpit,
  ...headsup,
  ...statusreports,
  ...review,
  ...handover,
  ...timeline,
  ...search,
  ...help,
  ...projects,
  ...settings,
  ...charter,
  ...stakeholders,
  ...workpackages,
  ...raci,
  ...milestones,
  ...tasks,
  ...raid,
  ...decisions,
  ...changes,
  ...suppliers,
  ...interfaces,
  ...glossary,
  ...lessons,
  ...diary,
  ...comm,
  ...meetings,
  ...acceptances,
];
