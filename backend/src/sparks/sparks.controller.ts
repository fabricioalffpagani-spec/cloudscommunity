import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { SparksService } from './sparks.service';

const SESSION_COOKIE_NAME = 'cc_session';

export function extractSessionToken(req: Request): string | null {
  const rawCookie = req.headers.cookie ?? '';
  const cookiePairs = rawCookie.split(';');

  for (const pair of cookiePairs) {
    const [name, ...rest] = pair.split('=');
    if (name?.trim() === SESSION_COOKIE_NAME) {
      return rest.join('=').trim() || null;
    }
  }

  return null;
}

@Controller('sparks')
export class SparksController {
  constructor(private readonly sparksService: SparksService) {}

  @Post('media/presign')
  async presignMedia(
    @Body() body: Record<string, unknown>,
    @Req() req: Request,
  ) {
    return this.sparksService.presignMedia(extractSessionToken(req), {
      mimeType: typeof body.mimeType === 'string' ? body.mimeType : undefined,
      sizeBytes:
        typeof body.sizeBytes === 'number' ? body.sizeBytes : undefined,
      width: typeof body.width === 'number' ? body.width : undefined,
      height: typeof body.height === 'number' ? body.height : undefined,
      durationMs:
        typeof body.durationMs === 'number' ? body.durationMs : undefined,
    });
  }

  @Post()
  async create(@Body() body: Record<string, unknown>, @Req() req: Request) {
    return this.sparksService.create(extractSessionToken(req), {
      mediaId: typeof body.mediaId === 'string' ? body.mediaId : undefined,
      roomId: typeof body.roomId === 'string' ? body.roomId : undefined,
      caption: typeof body.caption === 'string' ? body.caption : undefined,
    });
  }

  @Get()
  async listFeed(
    @Req() req: Request,
    @Query('cursor') cursor?: string,
    @Query('offset') offset?: string,
    @Query('limit') limit?: string,
    @Query('mine') mine?: string,
    @Query('authorId') authorId?: string,
    @Query('reposted') reposted?: string,
  ) {
    const parsedOffset =
      offset !== undefined ? Number.parseInt(offset, 10) : undefined;
    const parsedLimit =
      limit !== undefined ? Number.parseInt(limit, 10) : undefined;

    return this.sparksService.listFeed(extractSessionToken(req), {
      ...(mine === '1' ? { mine: true } : {}),
      ...(reposted === '1' ? { reposted: true } : {}),
      ...(authorId !== undefined ? { authorId } : {}),
      cursor: cursor?.trim() || undefined,
      offset:
        parsedOffset !== undefined && Number.isFinite(parsedOffset)
          ? parsedOffset
          : undefined,
      limit:
        parsedLimit !== undefined && Number.isFinite(parsedLimit)
          ? parsedLimit
          : undefined,
    });
  }

  @Get('sharing-clouds')
  sharingClouds(@Req() req: Request) {
    return this.sparksService.sharingClouds(extractSessionToken(req));
  }

  @Get(':id/engagement')
  engagement(@Param('id') id: string, @Req() req: Request) {
    return this.sparksService.engagement(extractSessionToken(req), id);
  }

  @Post(':id/repost')
  repost(
    @Param('id') id: string,
    @Body('reposted') reposted: unknown,
    @Req() req: Request,
  ) {
    return this.sparksService.repost(extractSessionToken(req), id, reposted);
  }

  @Post(':id/discuss')
  discuss(@Param('id') id: string, @Req() req: Request) {
    return this.sparksService.discuss(extractSessionToken(req), id);
  }

  @Get(':id')
  async findById(@Param('id') id: string, @Req() req: Request) {
    return this.sparksService.findById(extractSessionToken(req), id);
  }

  @Get(':id/comments')
  comments(@Param('id') id: string, @Req() req: Request) {
    return this.sparksService.comments(
      id,
      undefined,
      undefined,
      extractSessionToken(req),
    );
  }

  @Post(':id/watch')
  watch(
    @Param('id') id: string,
    @Body('watchedMs') watchedMs: unknown,
    @Req() req: Request,
  ) {
    return this.sparksService.recordWatch(
      extractSessionToken(req),
      id,
      watchedMs,
    );
  }

  @Post(':id/comments')
  comment(
    @Param('id') id: string,
    @Body('body') body: unknown,
    @Req() req: Request,
    @Body('replyToId') replyToId?: unknown,
  ) {
    return this.sparksService.comment(
      extractSessionToken(req),
      id,
      body,
      undefined,
      replyToId,
    );
  }

  @Post(':id/comments/:commentId/like')
  likeComment(
    @Param('id') id: string,
    @Param('commentId') commentId: string,
    @Body('liked') liked: unknown,
    @Req() req: Request,
  ) {
    return this.sparksService.likeComment(
      extractSessionToken(req),
      id,
      commentId,
      liked,
    );
  }

  @Post(':id/comments/:commentId/reports')
  reportComment(
    @Param('id') id: string,
    @Param('commentId') commentId: string,
    @Body('reason') reason: unknown,
    @Req() req: Request,
  ) {
    return this.sparksService.reportComment(
      extractSessionToken(req),
      id,
      commentId,
      reason,
    );
  }

  @Post(':id/hype')
  async toggleHype(
    @Param('id') id: string,
    @Req() req: Request,
    @Body('liked') liked?: unknown,
  ) {
    return this.sparksService.toggleHype(
      extractSessionToken(req),
      id,
      typeof liked === 'boolean' ? liked : undefined,
    );
  }

  @Post(':id/share')
  share(@Param('id') id: string) {
    return this.sparksService.recordShare(id);
  }

  @Post(':id/reports')
  report(
    @Param('id') id: string,
    @Body('reason') reason: unknown,
    @Req() req: Request,
  ) {
    return this.sparksService.report(extractSessionToken(req), id, reason);
  }

  @Delete(':id')
  async delete(@Param('id') id: string, @Req() req: Request) {
    return this.sparksService.delete(extractSessionToken(req), id);
  }
}
