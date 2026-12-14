import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CloudModule } from '../clouds/cloud.module';
import { PrismaModule } from '../infrastructure/prisma/prisma.module';
import { SparksController } from './sparks.controller';
import { SparksService } from './sparks.service';

import { SparkRoomsController } from './spark-rooms.controller';
import { SparkRoomsService } from './spark-rooms.service';
import { PushNotificationsModule } from '../infrastructure/push/push-notifications.module';
import { SparkNotificationsService } from './spark-notifications.service';

@Module({
  imports: [PrismaModule, AuthModule, CloudModule, PushNotificationsModule],
  controllers: [SparksController, SparkRoomsController],
  providers: [SparksService, SparkRoomsService, SparkNotificationsService],
  exports: [SparksService],
})
export class SparksModule {}
