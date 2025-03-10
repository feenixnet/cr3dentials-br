import { Injectable, OnModuleInit } from '@nestjs/common';
import { EmailTemplate } from '../template.interface';
import { TemplateProvider } from '../template.provider';
import * as path from 'path';
import { format } from 'date-fns';

@Injectable()
export class VerificationRequestTemplate
  implements EmailTemplate, OnModuleInit
{
  private templateSource: string;

  constructor(private readonly templateProvider: TemplateProvider) {}

  /**
   * Load template on module initialization and register with provider
   */
  async onModuleInit() {
    // Load template from file
    this.templateSource = await TemplateProvider.loadTemplateFile(
      path.join(process.cwd(), 'templates/verification-request.hbs'),
    );

    // Register this template with the provider
    this.templateProvider.registerTemplate(this);
  }

  /**
   * Get template name
   */
  getName(): string {
    return 'verification-request';
  }

  /**
   * Render template with provided data
   *
   * @param data Template variables
   * @returns Rendered HTML
   */
  async render(data: Record<string, any>): Promise<string> {
    // Format dates if they exist
    const formattedData = { ...data };

    if (formattedData.requestDate) {
      const requestDate = new Date(formattedData.requestDate);
      formattedData.requestDate = format(requestDate, 'MMMM d, yyyy');
    }

    if (formattedData.dueDate) {
      const dueDate = new Date(formattedData.dueDate);
      formattedData.dueDate = format(dueDate, 'MMMM d, yyyy');
      formattedData.dueDateExists = true;
    } else {
      formattedData.dueDateExists = false;
    }

    // Add current year for copyright
    formattedData.year = new Date().getFullYear();

    // Set default logo URL if not provided
    formattedData.logoUrl =
      formattedData.logoUrl || 'https://cr3dentials.com/logo.png';

    // Set default URLs if not provided
    formattedData.privacyUrl =
      formattedData.privacyUrl || 'https://cr3dentials.com/privacy';
    formattedData.termsUrl =
      formattedData.termsUrl || 'https://cr3dentials.com/terms';
    formattedData.helpUrl =
      formattedData.helpUrl || 'https://cr3dentials.com/help';

    // Set default support phone if not provided
    formattedData.supportPhone =
      formattedData.supportPhone || '+1 (800) CR3-HELP';

    return TemplateProvider.compileTemplate(this.templateSource, formattedData);
  }

  /**
   * Get default subject line
   *
   * @param data Template variables
   * @returns Default subject line
   */
  getDefaultSubject(data: Record<string, any>): string {
    return `[Cr3dentials] ${data.requesterEmail} has requested your verification`;
  }
}
