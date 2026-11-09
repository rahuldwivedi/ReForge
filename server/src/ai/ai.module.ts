import { Module, Global } from '@nestjs/common';
import { AIService } from './ai.service.js';

@Global()
@Module({
  providers: [AIService],
  exports: [AIService]
})
export class AIModule {}
