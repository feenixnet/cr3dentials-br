import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Req,
  Query,
} from '@nestjs/common';
import { UserService } from './user.service';
import { PrivyAuthGuard } from '../privy/privy-auth.guard';

@Controller('user')
@UseGuards(PrivyAuthGuard)
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get('/me')
  @UseGuards(PrivyAuthGuard)
  findMe(@Req() req) {
    return this.userService.findMe(req.user.id);
  }

  @Get('/find/prover')
  findProver(@Query() query: { search: string }, @Req() req) {
    return this.userService.findProver(req.user.id, query.search);
  }
}
