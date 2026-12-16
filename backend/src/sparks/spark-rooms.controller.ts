import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { extractSessionToken } from './sparks.controller';
import { SparkRoomsService } from './spark-rooms.service';
import { SparksService } from './sparks.service';

@Controller('spark-rooms')
export class SparkRoomsController {
  constructor(
    private readonly rooms: SparkRoomsService,
    private readonly sparks: SparksService,
  ) {}

  private async member(req: Request) {
    return (await this.rooms.user(extractSessionToken(req)))!;
  }

  @Get()
  async list(@Req() req: Request) {
    return this.rooms.list(
      await this.rooms.user(extractSessionToken(req), false),
    );
  }
  @Post()
  async create(@Req() req: Request, @Body() input: Record<string, unknown>) {
    return this.rooms.create(await this.member(req), input);
  }
  @Get('destinations')
  async destinations(@Req() req: Request) {
    return this.rooms.destinations(await this.member(req));
  }

  @Get('sequences')
  async sequences(@Req() req: Request) {
    return this.rooms.sequences(
      await this.rooms.user(extractSessionToken(req), false),
    );
  }

  @Get('library')
  async library(@Req() req: Request) {
    return this.rooms.library(await this.member(req));
  }

  @Get('sequences/:hostId')
  async profileSequences(
    @Req() req: Request,
    @Param('hostId', ParseUUIDPipe) hostId: string,
  ) {
    return this.rooms.sequences(
      await this.rooms.user(extractSessionToken(req), false),
      hostId,
    );
  }

  @Delete('sequences/:id')
  async deleteSequence(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.rooms.deleteSequence(await this.member(req), id);
  }

  @Get(':id')
  async detail(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.rooms.detail(
      await this.rooms.user(extractSessionToken(req), false),
      id,
    );
  }
  @Post(':id/join')
  async join(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body('role') role?: string,
  ) {
    return this.rooms.join(await this.member(req), id, role);
  }
  @Post(':id/sparks/:sparkId/like')
  async like(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sparkId', ParseUUIDPipe) sparkId: string,
    @Body('liked') liked: unknown,
  ) {
    return this.rooms.like(await this.member(req), id, sparkId, liked);
  }
  @Patch(':id')
  async settings(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: Record<string, unknown>,
  ) {
    return this.rooms.settings(await this.member(req), id, input);
  }

  @Get(':id/sparks/:sparkId/comments')
  async comments(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sparkId', ParseUUIDPipe) sparkId: string,
    @Query('highlight') highlight?: string,
  ) {
    await this.rooms.requireOpenSequence(
      await this.rooms.user(extractSessionToken(req), false),
      id,
    );
    return this.sparks.comments(
      sparkId,
      id,
      highlight,
      extractSessionToken(req),
    );
  }

  @Post(':id/sparks/:sparkId/comments')
  async comment(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sparkId', ParseUUIDPipe) sparkId: string,
    @Body('body') body: unknown,
    @Body('replyToId') replyToId?: unknown,
  ) {
    const room = await this.rooms.requireOpenSequence(
      await this.member(req),
      id,
    );
    return this.sparks.comment(
      extractSessionToken(req),
      sparkId,
      body,
      room,
      replyToId,
    );
  }

  @Post(':id/sparks/:sparkId/comments/:commentId/like')
  async likeComment(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sparkId', ParseUUIDPipe) sparkId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Body('liked') liked: unknown,
  ) {
    await this.rooms.requireOpenSequence(await this.member(req), id);
    return this.sparks.likeComment(
      extractSessionToken(req),
      sparkId,
      commentId,
      liked,
      id,
    );
  }

  @Post(':id/sparks/:sparkId/comments/:commentId/reports')
  async reportComment(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sparkId', ParseUUIDPipe) sparkId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Body('reason') reason: unknown,
  ) {
    await this.rooms.requireOpenSequence(await this.member(req), id);
    return this.sparks.reportComment(
      extractSessionToken(req),
      sparkId,
      commentId,
      reason,
      id,
    );
  }

  @Post(':id/sparks/:sparkId/reports')
  async report(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sparkId', ParseUUIDPipe) sparkId: string,
    @Body('reason') reason: unknown,
  ) {
    await this.rooms.requireOpenSequence(await this.member(req), id);
    return this.sparks.report(extractSessionToken(req), sparkId, reason, id);
  }

  @Post(':id/sparks/:sparkId/add-to-sequence/:destinationId')
  async addToSequence(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sparkId', ParseUUIDPipe) sparkId: string,
    @Param('destinationId', ParseUUIDPipe) destinationId: string,
  ) {
    return this.rooms.addToOwnSequence(
      await this.member(req),
      id,
      sparkId,
      destinationId,
    );
  }
  @Post(':id/ban/:userId')
  async ban(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) target: string,
  ) {
    return this.rooms.ban(await this.member(req), id, target);
  }
  @Post(':id/queue/:sparkId')
  async add(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sparkId', ParseUUIDPipe) sparkId: string,
  ) {
    return this.rooms.select(await this.member(req), id, sparkId, false);
  }
  @Delete(':id/queue/:sparkId')
  async remove(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sparkId', ParseUUIDPipe) sparkId: string,
  ) {
    return this.rooms.select(await this.member(req), id, sparkId, true);
  }
  @Post(':id/chat')
  async chat(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: Record<string, unknown>,
  ) {
    return this.rooms.chat(await this.member(req), id, input.body);
  }

  @Post(':id/reactions')
  async react(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: Record<string, unknown>,
  ) {
    return this.rooms.react(await this.member(req), id, input.emoji);
  }
}
