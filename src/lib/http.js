// Kleine HTTP-Helfer für Routen.
function notFound(message = 'Dieser Eintrag existiert nicht (mehr).') {
  const err = new Error(message);
  err.status = 404;
  err.publicMessage = message;
  return err;
}

// Zurück zur Liste: bei htmx wird stattdessen ein Teilstück gerendert (Aufrufer entscheidet).
const isHtmx = (req) => req.get('hx-request') === 'true';

module.exports = { notFound, isHtmx };
