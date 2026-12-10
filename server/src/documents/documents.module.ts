import { Module } from '@nestjs/common';
import { IngestionModule } from '../ingestion/ingestion.module.ts';
import { DocumentsController } from './documents.controller.ts';
import { DocumentsService } from './documents.service.ts';

// Documents feature (FR-3, FR-7). Storage (StorageDisk) and the database are global modules
// registered in app.module.ts. IngestionModule gives us its queue, to process each upload.
@Module({
  imports: [IngestionModule],
  controllers: [DocumentsController],
  providers: [DocumentsService],
})
export class DocumentsModule {}
