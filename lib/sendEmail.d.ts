export interface TurboSmtpAttachment {
  name: string;
  content: string;
  type: string;
}

export interface SendEmailParams {
  to: string;
  subject: string;
  text: string;
  html?: string;
  cc?: string;
  bcc?: string;
  reference_id?: string;
  attachments?: TurboSmtpAttachment[];
}

export type TurboSmtpRegion = 'global' | 'eu';

export function getTurboSmtpRegion(): TurboSmtpRegion;
export function getTurboSmtpEndpoint(): string;
export function sendEmail(params: SendEmailParams): Promise<any>;

declare const _default: {
  sendEmail: typeof sendEmail;
  getTurboSmtpRegion: typeof getTurboSmtpRegion;
  getTurboSmtpEndpoint: typeof getTurboSmtpEndpoint;
};

export default _default;
