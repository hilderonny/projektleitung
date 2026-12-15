// Fehler, deren Meldung (deutsch) an den Browser geht; status = HTTP-Status.
export class ClientError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
