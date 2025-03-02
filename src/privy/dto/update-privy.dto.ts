import { PartialType } from '@nestjs/mapped-types';
import { CreatePrivyDto } from './create-privy.dto';

export class UpdatePrivyDto extends PartialType(CreatePrivyDto) {}
