// Errors from signing in to Google or calling the Calendar API. `kind` tells
// the caller what to do next:
//   auth      access was revoked or expired: the user has to reconnect
//   network   Google couldn't be reached, or is busy: try again later
//   notFound  the calendar or event no longer exists
//   forbidden this Google Cloud client can't use the calendar or event
//   config    the OAuth client ID or secret is wrong
//   scope     the user didn't grant the calendar permission
//   cancelled the user cancelled signing in
//   api       anything else Google rejected

export class GoogleError extends Error {
  constructor(message, kind = 'api', { status = 0, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'GoogleError';
    this.kind = kind;
    this.status = status;
  }
}

export const OFFLINE_MESSAGE = 'Couldn’t reach Google. Check your internet connection; Temporal will try again.';
