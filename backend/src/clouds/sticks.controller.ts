import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import type { Request } from 'express';
import { extractSessionToken } from '../sparks/sparks.controller';
import { SticksService } from './sticks.service';

@Controller('sticks')
export class SticksController {
  constructor(private readonly sticks: SticksService) {}

  @Get()
  list(
    @Req() request: Request,
    @Query('mine') mine?: string,
    @Query('q') query?: string,
    @Query('offset') offset?: string,
    @Query('ownerId') ownerId?: string,
    @Query('previews') previews?: string,
    @Query('gifs') gifs?: string,
  ) {
    const parsed = Number(offset ?? 0);
    return this.sticks.list(
      extractSessionToken(request),
      mine === '1',
      query,
      Number.isSafeInteger(parsed) && parsed > 0 && parsed < 10_000
        ? parsed
        : 0,
      ownerId,
      { previews: previews === '1', gifs: gifs === '1' },
    );
  }

  @Post()
  create(@Req() request: Request, @Body() body: Record<string, unknown>) {
    return this.sticks.write(extractSessionToken(request), body ?? {});
  }

  @Get(':id/preview/:stickerId')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async preview(
    @Req() request: Request,
    @Param('id') id: string,
    @Param('stickerId') stickerId: string,
  ) {
    const { bytes, type } = await this.sticks.preview(
      extractSessionToken(request),
      id,
      stickerId,
    );
    return new StreamableFile(bytes, { type });
  }

  @Get(':id')
  detail(
    @Req() request: Request,
    @Param('id') id: string,
    @Query('ownerId') ownerId?: string,
  ) {
    return this.sticks.detail(extractSessionToken(request), id, ownerId);
  }

  @Patch(':id')
  update(
    @Req() request: Request,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.sticks.write(extractSessionToken(request), body ?? {}, id);
  }

  @Post(':id/save')
  save(@Req() request: Request, @Param('id') id: string) {
    return this.sticks.save(extractSessionToken(request), id);
  }

  @Delete(':id')
  remove(@Req() request: Request, @Param('id') id: string) {
    return this.sticks.remove(extractSessionToken(request), id);
  }
}
