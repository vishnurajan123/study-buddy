import { Test, TestingModule } from '@nestjs/testing';
import { healthResponseSchema } from 'core';
import { AppController } from './app.controller.ts';
import { AppService } from './app.service.ts';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('returns the hello message', () => {
    expect(appController.getHello()).toBe('Hello from Study Buddy API');
  });

  it('returns a health response matching the shared schema', () => {
    expect(healthResponseSchema.safeParse(appController.getHealth()).success).toBe(true);
  });
});
