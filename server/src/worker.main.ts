import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrapWorker() {
  process.env.REFORGE_ROLE = 'worker';
  const app = await NestFactory.createApplicationContext(AppModule);
  app.enableShutdownHooks();
  console.log('ReForge decoupled BullMQ worker started (REFORGE_ROLE=worker)');
}

bootstrapWorker().catch((err) => {
  console.error('Worker bootstrap failed:', err);
  process.exit(1);
});
