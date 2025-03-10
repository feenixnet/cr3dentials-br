import { Process, Processor } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { Job } from 'bull';
import { EmailService } from '../../email/email.service';
import { format } from 'date-fns';
import { isEmailAddress } from 'src/utils/string-validator';

@Processor('email')
export class EmailProcessor {
  private readonly logger = new Logger(EmailProcessor.name);

  constructor(private readonly emailService: EmailService) {}

  @Process('send-verification-request')
  async handleVerificationRequestEmail(job: Job): Promise<any> {
    this.logger.log(
      `Processing verification email job ${job.id} for session ${job.data.session.id}`,
    );

    const {
      templateName,
      session,
      requester,
      verifier,
      verificationUrl,
      isReminder,
    } = job.data;

    try {
      // Format the expiry date
      const expiryDate = session.expiryDate
        ? new Date(session.expiryDate)
        : null;
      const formattedExpiryDate = expiryDate
        ? format(expiryDate, 'MMMM d, yyyy')
        : null;
      console.log('verifier', verifier);
      // Determine verifier details
      const verifierEmail = isEmailAddress(verifier.email)
        ? verifier.email
        : null;

      if (!verifierEmail) {
        throw new Error('Invalid verifier information provided');
      }
      // Prepare email subject with reminder indicator if needed
      const subject = isReminder
        ? `[REMINDER] [Cr3dentials] ${requester.email} has requested your verification`
        : `[Cr3dentials] ${requester.email} has requested your verification`;

      // Send the email
      const result = await this.emailService.sendTemplateEmail({
        templateName,
        to: verifierEmail,
        subject,
        data: {
          requesterEmail: requester.email,
          verifierEmail,
          credentialType: 'Income Verification',
          verificationDescription: session.description,
          requestDate: new Date(),
          dueDate: formattedExpiryDate,
          requesterMessage: session.description,
          verificationUrl,
          dueDateExists: !!formattedExpiryDate,
          logoUrl:
            process.env.LOGO_URL || 'https://cr3dentials.com/assets/logo.png',
          privacyUrl:
            process.env.PRIVACY_URL || 'https://cr3dentials.com/privacy',
          termsUrl: process.env.TERMS_URL || 'https://cr3dentials.com/terms',
          helpUrl: process.env.HELP_URL || 'https://cr3dentials.com/help',
        },
      });

      this.logger.log(
        `Sent verification email for session ${session.id} to ${verifierEmail}`,
      );
      return result;
    } catch (error) {
      this.logger.error(
        `Failed to send verification email for session ${session.id}: ${error.message}`,
        error.stack,
      );
      throw error; // Rethrow to trigger Bull's retry mechanism
    }
  }

  @Process('send-verification-reminder')
  async handleVerificationReminderEmail(job: Job): Promise<any> {
    return this.handleVerificationRequestEmail(job);
  }
}
