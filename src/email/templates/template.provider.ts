import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import * as handlebars from 'handlebars';
import * as fs from 'fs/promises';
import * as path from 'path';
import { EmailTemplate } from './template.interface';

@Injectable()
export class TemplateProvider implements OnModuleInit {
  private readonly logger = new Logger(TemplateProvider.name);
  private templates: Map<string, EmailTemplate> = new Map();

  constructor(private moduleRef: ModuleRef) {}

  /**
   * Initialize template provider by loading all template implementations
   */
  async onModuleInit() {
    // This will be populated by template implementations registered as providers
    this.logger.log('Template provider initialized');
  }

  /**
   * Register a template implementation
   *
   * @param template The template implementation
   */
  registerTemplate(template: EmailTemplate): void {
    const templateName = template.getName();

    if (this.templates.has(templateName)) {
      this.logger.warn(
        `Template "${templateName}" is already registered. Overriding...`,
      );
    }

    this.templates.set(templateName, template);
    this.logger.log(`Template "${templateName}" registered successfully`);
  }

  /**
   * Get a template by name
   *
   * @param templateName The name of the template to retrieve
   * @returns Template implementation
   */
  getTemplate(templateName: string): EmailTemplate {
    const template = this.templates.get(templateName);

    if (!template) {
      throw new Error(`Template "${templateName}" not found`);
    }

    return template;
  }

  /**
   * Render a template with provided data
   *
   * @param templateName The name of the template to render
   * @param data Template variables
   * @returns Promise with rendered HTML
   */
  async render(
    templateName: string,
    data: Record<string, any>,
  ): Promise<string> {
    const template = this.getTemplate(templateName);
    return template.render(data);
  }

  /**
   * Get default subject for a template
   *
   * @param templateName The name of the template
   * @param data Template variables
   * @returns Default subject line
   */
  getDefaultSubject(templateName: string, data: Record<string, any>): string {
    const template = this.getTemplate(templateName);
    return template.getDefaultSubject(data);
  }

  /**
   * Utility method to load a template file from disk
   *
   * @param templatePath Path to the template file
   * @returns Promise with file contents
   */
  static async loadTemplateFile(templatePath: string): Promise<string> {
    try {
      const fullPath = path.resolve(templatePath);
      return await fs.readFile(fullPath, 'utf-8');
    } catch (error) {
      throw new Error(
        `Failed to load template file at ${templatePath}: ${error.message}`,
      );
    }
  }

  /**
   * Utility method to compile a Handlebars template
   *
   * @param templateSource Handlebars template source
   * @param data Template variables
   * @returns Rendered template
   */
  static compileTemplate(
    templateSource: string,
    data: Record<string, any>,
  ): string {
    try {
      const template = handlebars.compile(templateSource);
      return template(data);
    } catch (error) {
      throw new Error(`Failed to compile template: ${error.message}`);
    }
  }
}
