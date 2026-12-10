import { Module } from '@nestjs/common';
import { DocumentsController } from './documents.controller.ts';
import { DocumentsService } from './documents.service.ts';

// Documents feature (FR-3, FR-7). Storage (StorageDisk) and the database are global modules
// registered in app.module.ts, so nothing needs importing here.
@Module({
  controllers: [DocumentsController],
  providers: [DocumentsService],
})
export class DocumentsModule {}
