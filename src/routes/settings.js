// Einstellungen der Instanz (Bearbeitername). Erreichbar auch ohne aktives Projekt.
const express = require('express');
const appsettings = require('../services/appsettings');
const { parseForm } = require('../lib/validate');

const router = express.Router();

function render(res, user, { values, errors = {}, status = 200 } = {}) {
  res.status(status).render('einstellungen', {
    title: 'Einstellungen',
    values: values ?? { user_name: user.name },
    errors,
    instanceId: user.instanceId,
  });
}

router.get('/einstellungen', (req, res) => {
  render(res, req.user);
});

router.post('/einstellungen', (req, res) => {
  const { data, errors, values } = parseForm(appsettings.userSchema, req.body);
  if (errors) return render(res, req.user, { values, errors, status: 422 });
  appsettings.setUserName(req.projects.registry, data.user_name);
  res.flash('Einstellungen gespeichert.');
  res.redirect('/einstellungen');
});

module.exports = router;
