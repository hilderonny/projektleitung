const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const nunjucks = require('nunjucks');
const fmt = require('./lib/format');
const { markHtml } = require('./lib/highlight');
const { buildNav, quickCreate } = require('./nav');
const { notFoundHandler, errorHandler } = require('./middleware/errors');
const {
  cookiesAndFlash,
  csrf,
  projectContext,
  userContext,
  accessGuard,
} = require('./middleware/context');

function createApp({ manager, config, logger }) {
  const app = express();
  app.disable('x-powered-by');
  app.locals.manager = manager;
  app.locals.config = config;

  const env = nunjucks.configure(path.join(__dirname, 'views'), {
    autoescape: true,
    express: app,
    noCache: process.env.NODE_ENV !== 'production',
  });
  env.addFilter('datum', fmt.formatDate);
  env.addFilter('datumzeit', fmt.formatDateTime);
  env.addFilter('wochentag', fmt.weekdayShort);
  env.addFilter('zahl', fmt.formatNumber);
  env.addFilter('euro', (n) =>
    n === null || n === undefined || n === '' ? '' : `${fmt.formatNumber(n, 2)} €`,
  );
  // Suchtreffer: erst escapen, dann Platzhalter zu <mark> (siehe lib/highlight.js)
  env.addFilter('mark', (s) => new nunjucks.runtime.SafeString(markHtml(s)));
  env.addFilter('zeilen', (s) =>
    String(s ?? '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean),
  );
  app.set('view engine', 'njk');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          fontSrc: ["'self'"],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: null, // lokal läuft alles über http
        },
      },
      hsts: false,
    }),
  );

  // Schutz gegen DNS-Rebinding: nur lokale Host-Header zulassen
  app.use((req, res, next) => {
    const host = (req.headers.host || '').replace(/:\d+$/, '');
    if (['localhost', '127.0.0.1', '[::1]'].includes(host)) return next();
    return res.status(400).type('text').send('Ungültiger Host.');
  });
  if (config.accessToken) app.use(accessGuard(config.accessToken));

  app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: 0 }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookiesAndFlash);
  app.use(csrf);
  app.use(userContext(manager));
  app.use(projectContext(manager));

  app.use((req, res, next) => {
    res.locals.path = req.path;
    res.locals.nav = buildNav(req.path);
    res.locals.quickCreate = quickCreate;
    res.locals.currentUrl = req.originalUrl;
    // Für die Kopfzeile von Ausdrucken („Gedruckt am … von …“)
    res.locals.printedAt = fmt.formatLocalDateTime(new Date());
    next();
  });

  app.get('/health', (req, res) => {
    manager.registry.prepare('SELECT 1 AS ok').get();
    res.json({ ok: true });
  });
  app.use(require('./routes/home'));
  app.use(require('./routes/cockpit'));
  app.use(require('./routes/help'));
  app.use(require('./routes/settings'));
  app.use(require('./routes/history'));
  app.use(require('./routes/search'));
  app.use(require('./routes/timeline'));
  app.use(require('./routes/statusreports'));
  app.use(require('./routes/review'));
  app.use(require('./routes/handover'));
  app.use(require('./routes/headsup'));
  app.use(require('./routes/project'));
  app.use(require('./routes/transfer'));
  app.use(require('./routes/projects'));
  app.use(require('./routes/stakeholders'));
  app.use(require('./routes/workpackages'));
  app.use(require('./routes/raci'));
  app.use(require('./routes/milestones'));
  app.use(require('./routes/tasks'));
  app.use(require('./routes/meetings'));
  app.use(require('./routes/diary'));
  app.use(require('./routes/acceptances'));
  app.use(require('./routes/lessons'));
  const commRoutes = require('./routes/comm');
  app.use(commRoutes.hub);
  app.use(commRoutes.events);
  app.use(commRoutes.reports);
  app.use(commRoutes.stakeholders);
  app.use(require('./routes/glossary'));
  app.use(require('./routes/raid'));
  app.use(require('./routes/decisions'));
  app.use(require('./routes/changes'));
  app.use(require('./routes/suppliers'));
  app.use(require('./routes/deliveries'));
  app.use(require('./routes/defects'));
  const interfaceRoutes = require('./routes/interfaces');
  app.use(interfaceRoutes.router);
  app.use(interfaceRoutes.qRouter);
  app.use(require('./routes/links').router);

  app.use(notFoundHandler);
  app.use(errorHandler(logger));

  return app;
}

module.exports = { createApp };
