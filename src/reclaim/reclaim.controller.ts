// import { Controller, Get, Post, Body, HttpStatus } from '@nestjs/common';
// import { ReclaimService } from './reclaim.service';

// @Controller('reclaim')
// export class ReclaimController {
//   constructor(private readonly reclaimService: ReclaimService) {}

//   @Post('generate-config')
//   async generateConfig(@Body() dto: GenerateConfigDto) {
//     return this.reclaimService.generateConfig(dto);
//   }

//   @Post('receive-proofs')
//   async receiveProofs(@Body() body: string) {
//     const proofs = await this.reclaimService.receiveProofs(body);
//     return {
//       status: HttpStatus.OK,
//       proofs,
//     };
//   }

//   @Get('providers')
//   getProviders() {
//     return this.reclaimService.getProviders();
//   }
// }
