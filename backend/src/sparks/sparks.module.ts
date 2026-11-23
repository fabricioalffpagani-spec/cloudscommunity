import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CloudModule } from '../clouds/cloud.module';
import { PrismaModule } from '../infrastructure/prisma/prisma.module';
import { SparksController } from './sparks.controller';
import { SparksService } from './sparks.service';

@Module({
  imports: [PrismaModule, AuthModule, CloudModule],
  controllers: [SparksController],
  providers: [SparksService],
  exports: [SparksService],
})
export class SparksModule {}
