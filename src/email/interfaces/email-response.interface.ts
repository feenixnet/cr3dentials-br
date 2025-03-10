export interface EmailResponse {
  /**
   * Whether the email was sent successfully
   */
  success: boolean;

  /**
   * The message ID from the email provider (if successful)
   */
  messageId: string | undefined | null;

  /**
   * Error message (if any)
   */
  error: string | null;
}
