import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import type { StoredUpload } from '@nestjs/storage';
import {
  documentIdSchema,
  pasteNotesSchema,
  renameDocumentSchema,
  uploadFieldsSchema,
  type DocumentDetailDto,
  type DocumentDto,
  type PasteNotesInput,
  type PublicUser,
  type RenameDocumentInput,
  type UploadFields,
} from 'core';
import { assertNotDemo } from '../demo/demo-account.ts';
import { DocumentsService } from './documents.service.ts';
import { documentUploadOptions } from './upload.ts';

// @Param('id', id) validates the :id with a core schema: a malformed id is a 400, instead of a
// Postgres error ("invalid input syntax for type uuid") that would surface as a 500.
const id = { schema: documentIdSchema };

// /api/documents. No @Public(): the global guard requires a valid token on every route here.
@Controller('documents')
export class DocumentsController {
  constructor(
    private readonly documents: DocumentsService,
    private readonly config: ConfigService,
  ) {}

  @Get()
  list(@CurrentUser() user: PublicUser): Promise<DocumentDto[]> {
    return this.documents.list(user.id);
  }

  @Get(':id')
  get(@CurrentUser() user: PublicUser, @Param('id', id) docId: string): Promise<DocumentDetailDto> {
    return this.documents.get(user.id, docId);
  }

  // Upload: a multipart/form-data request (what a browser sends for <input type="file">) with the
  // file in the field "file" and an optional "title". FileInterceptor runs before this method:
  // multer reads the request and uploadToDisk streams the file into storage, checking type and size.
  @Post()
  @UseInterceptors(FileInterceptor('file', documentUploadOptions))
  async upload(
    @CurrentUser() user: PublicUser,
    @UploadedFile() file: StoredUpload | undefined,
    @Body({ schema: uploadFieldsSchema }) fields: UploadFields,
  ): Promise<DocumentDto> {
    if (!file) throw new BadRequestException('Choose a file to upload');
    return this.documents.createFromUpload(user.id, file, fields.title);
  }

  // Pasted notes: plain JSON { title, text }. A separate route because a file upload and a JSON
  // body need different parsers (multer vs JSON) and different validation.
  @Post('text')
  paste(@CurrentUser() user: PublicUser, @Body({ schema: pasteNotesSchema }) body: PasteNotesInput): Promise<DocumentDto> {
    return this.documents.createFromText(user.id, body);
  }

  @Patch(':id')
  rename(
    @CurrentUser() user: PublicUser,
    @Param('id', id) docId: string,
    @Body({ schema: renameDocumentSchema }) body: RenameDocumentInput,
  ): Promise<DocumentDto> {
    assertNotDemo(this.config, user, 'renamed');
    return this.documents.rename(user.id, docId, body.title);
  }

  // "Find topics" for a ready document that has none (the language models were out when it was
  // processed). 202 Accepted: the work is queued, not done; the list shows 'processing' until it is.
  @Post(':id/topics')
  @HttpCode(202)
  findTopics(@CurrentUser() user: PublicUser, @Param('id', id) docId: string): Promise<DocumentDto> {
    return this.documents.findTopics(user.id, docId);
  }

  @Delete(':id')
  @HttpCode(204) // 204 No Content: done, nothing to send back
  remove(@CurrentUser() user: PublicUser, @Param('id', id) docId: string): Promise<void> {
    assertNotDemo(this.config, user, 'deleted');
    return this.documents.remove(user.id, docId);
  }
}
