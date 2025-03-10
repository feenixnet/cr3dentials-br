import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ResendService } from 'nestjs-resend';
import { TemplateProvider } from './templates/template.provider';
import { EmailResponse } from './interfaces/email-response.interface';
import { EmailOptions } from './interfaces/email-options.interface';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly defaultFrom: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly resendService: ResendService,
    private readonly templateProvider: TemplateProvider,
  ) {
    this.defaultFrom = this.configService.get<string>(
      'DEFAULT_FROM_EMAIL',
      'noreply@yourdomain.com',
    );
  }

  /**
   * Send an email using a template
   *
   * @param options Email sending options including template name, recipient, and data
   * @returns Promise with sending result
   */
  async sendTemplateEmail(options: EmailOptions): Promise<EmailResponse> {
    try {
      const { templateName, to, subject, data, from, cc, bcc, attachments } =
        options;

      // Get rendered HTML from template provider
      const html = await this.templateProvider.render(templateName, data);

      // Send email via Resend
      const result = await this.resendService.send({
        from: from || this.defaultFrom,
        to,
        subject,
        html,
        cc,
        bcc,
        attachments,
      });

      this.logger.log(
        `Email sent successfully to ${to} using template "${templateName}"`,
      );
      return {
        success: true,
        messageId: result.data?.id,
        error: null,
      };
    } catch (error) {
      this.logger.error(
        `Failed to send email to ${options.to} using template "${options.templateName}"`,
        error.stack,
      );

      return {
        success: false,
        messageId: null,
        error: error.message,
      };
    }
  }

  /**
   * Send a simple email without a template
   *
   * @param options Email options with HTML content
   * @returns Promise with sending result
   */
  async sendRawEmail(options: {
    to: string | string[];
    subject: string;
    html: string;
    from?: string;
    cc?: string | string[];
    bcc?: string | string[];
    attachments?: {
      filename: string;
      content: Buffer;
    }[];
  }): Promise<EmailResponse> {
    try {
      const { to, subject, html, from, cc, bcc, attachments } = options;

      const result = await this.resendService.send({
        from: from || this.defaultFrom,
        to,
        subject,
        html,
        cc,
        bcc,
        attachments,
      });

      this.logger.log(`Raw email sent successfully to ${to}`);
      return {
        success: true,
        messageId: result.data?.id,
        error: null,
      };
    } catch (error) {
      this.logger.error(
        `Failed to send raw email to ${options.to}`,
        error.stack,
      );

      return {
        success: false,
        messageId: null,
        error: error.message,
      };
    }
  }

  /**
   * Send batch emails at once
   *
   * @param emails Array of email options
   * @returns Promise with array of sending results
   */
  async sendBatchEmails(
    emails: Array<{
      to: string | string[];
      subject: string;
      html?: string;
      text?: string;
      from?: string;
      cc?: string | string[];
      bcc?: string | string[];
      attachments?: {
        filename: string;
        content: Buffer;
      }[];
    }>,
  ): Promise<EmailResponse[]> {
    try {
      // Process emails to ensure they have a from address
      const processedEmails = emails.map((email) => ({
        ...email,
        from: email.from || this.defaultFrom,
      }));

      // Ensure each email has required text property for Resend API
      const validatedEmails = processedEmails.map((email) => ({
        ...email,
        text: email.text || email.html || '',
      }));

      const results = await this.resendService.sendBatch(validatedEmails);

      this.logger.log(`Batch of ${emails.length} emails sent successfully`);

      // Map results to our standard response format
      return (
        results.data?.data.map((result) => ({
          success: true,
          messageId: result.id,
          error: null,
        })) || []
      );
    } catch (error) {
      this.logger.error(`Failed to send batch emails`, error.stack);

      // Return array of error responses
      return emails.map(() => ({
        success: false,
        messageId: null,
        error: error.message,
      }));
    }
  }

  /**
   * Send batch template emails
   *
   * @param templateOptions Array of template email options
   * @returns Promise with array of sending results
   */
  async sendBatchTemplateEmails(
    templateOptions: EmailOptions[],
  ): Promise<EmailResponse[]> {
    try {
      // Process each template to generate HTML
      const emailPromises = templateOptions.map(async (options) => {
        const { templateName, to, subject, data, from, cc, bcc, attachments } =
          options;
        const html = await this.templateProvider.render(templateName, data);

        return {
          from: from || this.defaultFrom,
          to,
          subject,
          html,
          cc,
          bcc,
          attachments,
        };
      });

      // Wait for all templates to be processed
      const processedEmails = await Promise.all(emailPromises);

      // Send batch emails
      const results = await this.resendService.sendBatch(processedEmails);

      this.logger.log(
        `Batch of ${templateOptions.length} template emails sent successfully`,
      );

      // Map results to our standard response format
      return (
        results.data?.data.map((result) => ({
          success: true,
          messageId: result.id,
          error: null,
        })) || []
      );
    } catch (error) {
      this.logger.error(`Failed to send batch template emails`, error.stack);

      // Return array of error responses
      return templateOptions.map(() => ({
        success: false,
        messageId: null,
        error: error.message,
      }));
    }
  }
}
