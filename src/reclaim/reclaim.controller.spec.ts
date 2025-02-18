import { Test, TestingModule } from '@nestjs/testing';
import { ReclaimController } from './reclaim.controller';
import { ReclaimService } from './reclaim.service';

describe('ReclaimController', () => {
  let controller: ReclaimController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ReclaimController],
      providers: [ReclaimService],
    }).compile();

    controller = module.get<ReclaimController>(ReclaimController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
