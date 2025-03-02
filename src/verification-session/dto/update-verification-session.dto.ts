import { PartialType } from '@nestjs/mapped-types';
import { CreateVerificationSessionDto } from './create-verification-session.dto';

export class UpdateVerificationSessionDto extends PartialType(CreateVerificationSessionDto) {}
