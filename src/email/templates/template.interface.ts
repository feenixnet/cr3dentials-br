export interface EmailTemplate {
  /**
   * The unique name of the template
   */
  getName(): string;

  /**
   * Renders the template with provided data
   *
   * @param data Template variables
   * @returns Promise with rendered HTML
   */
  render(data: Record<string, any>): Promise<string>;

  /**
   * Gets default subject line for the template
   *
   * @param data Template variables
   * @returns Default subject line (can be overridden)
   */
  getDefaultSubject(data: Record<string, any>): string;
}
