export interface EmailOptions {
  /**
   * The name of the template to use
   */
  templateName: string;

  /**
   * Email recipient(s)
   */
  to: string | string[];

  /**
   * Email subject line
   */
  subject: string;

  /**
   * Data to be passed to the template
   */
  data: Record<string, any>;

  /**
   * Optional sender email address (will use default if not provided)
   */
  from?: string;

  /**
   * Optional CC recipients
   */
  cc?: string | string[];

  /**
   * Optional BCC recipients
   */
  bcc?: string | string[];

  /**
   * Optional email attachments
   */
  attachments?: {
    filename: string;
    content: Buffer;
  }[];
}
