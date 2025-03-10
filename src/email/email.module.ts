import { Module, DynamicModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ResendModule } from 'nestjs-resend';
import { EmailService } from './email.service';
import { TemplateProvider } from './templates/template.provider';

import { VerificationRequestTemplate } from './templates/templates/verification-request.template';

@Module({})
export class EmailModule {
  static forRoot(options: { apiKey: string }): DynamicModule {
    return {
      module: EmailModule,
      imports: [
        ConfigModule,
        ResendModule.forRoot({
          apiKey: options.apiKey,
        }),
      ],
      providers: [EmailService, TemplateProvider, VerificationRequestTemplate],
      exports: [EmailService],
    };
  }
}
