/**
 * What the "Delete account" dialog does after the server answers (ADR-0002 §3, issue strata-f4a).
 * Pure, so the rules are tested without a DOM; `sheets/account.ts` applies them.
 */
import type { DeleteOutcome } from '../../net/account';

/** The line the dialog shows, a key of `t.account.result`. */
export type DeleteMessage = 'deleted' | 'signedOut' | 'passwordNeeded' | 'wrongPassword' | 'refused' | 'busy' | 'offline' | 'error';

/** The dialog's next state. */
export interface DeleteStep {
  /** The dialog ends: show the message and a single OK. */
  done: boolean;
  /** Forget this device's sign-in. The save on the device is never touched. */
  forget: boolean;
  /** Show the password field (focused). */
  askPassword: boolean;
  /** What to say. */
  message: DeleteMessage;
}

const MESSAGE: Record<DeleteOutcome, DeleteMessage> = {
  deleted: 'deleted',
  'signed-out': 'signedOut',
  'password-needed': 'passwordNeeded',
  'wrong-password': 'wrongPassword',
  refused: 'refused',
  busy: 'busy',
  offline: 'offline',
  error: 'error',
};

/**
 * The step after an answer. Only `deleted` and `signed-out` end the dialog and forget the sign-in:
 * a token the server refuses is no use to keep, and the message points to the web page instead.
 * Every failure keeps the account, so nothing is lost by a bad connection.
 */
export function afterDelete(outcome: DeleteOutcome): DeleteStep {
  const ends = outcome === 'deleted' || outcome === 'signed-out';
  return {
    done: ends,
    forget: ends,
    askPassword: outcome === 'password-needed' || outcome === 'wrong-password',
    message: MESSAGE[outcome],
  };
}
