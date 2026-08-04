/**
 * Outbound e-mail / SMS transport.
 *
 * The real deployment swaps in a provider (SendGrid, Twilio, or a Moroccan
 * SMS gateway) by calling `setNotifier`. Everything upstream depends only on
 * this interface, so no feature code has to know which vendor is in play —
 * and tests can assert what would have been sent without any network.
 */

export interface OutboundMessage {
  to: string;
  subject?: string;
  body: string;
}

export interface Notifier {
  sendEmail(message: OutboundMessage): Promise<void>;
  sendSms(message: OutboundMessage): Promise<void>;
}

/** Records everything instead of sending it. The default outside production. */
export class InMemoryNotifier implements Notifier {
  readonly emails: OutboundMessage[] = [];
  readonly sms: OutboundMessage[] = [];

  async sendEmail(message: OutboundMessage): Promise<void> {
    this.emails.push(message);
  }

  async sendSms(message: OutboundMessage): Promise<void> {
    this.sms.push(message);
  }

  reset(): void {
    this.emails.length = 0;
    this.sms.length = 0;
  }
}

let current: Notifier = new InMemoryNotifier();

export function setNotifier(notifier: Notifier): void {
  current = notifier;
}

export function getNotifier(): Notifier {
  return current;
}
