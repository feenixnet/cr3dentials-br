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
} from '@nestjs/common';
import { UserService } from './user.service';
import { PrivyAuthGuard } from '../privy/privy-auth.guard';

@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get('/me')
  @UseGuards(PrivyAuthGuard)
  findMe(@Req() req) {
    console.log(req.user);
    return this.userService.findMe(req.user.id);
  }
}
