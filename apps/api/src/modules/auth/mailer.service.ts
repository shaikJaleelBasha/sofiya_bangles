import { loggingService } from '../../logging/index.js';

export interface MailMessage {
  to: string;
  subject: string;
  purpose: 'admin_magic_link' | 'password_reset';
  linkUrl?: string;
}

export interface MailerAdapter {
  send(message: MailMessage): Promise<void>;
}

/**
 * Default safe adapter that logs delivery metadata WITHOUT logging tokens/secrets.
 * Replace via `setMailerAdapter(...)` with SMTP / Resend / SES in production.
 */
const defaultMailerAdapter: MailerAdapter = {
  async send(message) {
    loggingService.info({
      moduleContext: 'MailerService',
      message: `Queued outbound email (${message.purpose})`,
      metadata: {
        purpose: message.purpose,
        subject: message.subject,
      },
    });
  },
};

let activeMailer: MailerAdapter = defaultMailerAdapter;

export function getMailerAdapter(): MailerAdapter {
  return activeMailer;
}

export function setMailerAdapter(adapter: MailerAdapter | null): void {
  activeMailer = adapter ?? defaultMailerAdapter;
}
