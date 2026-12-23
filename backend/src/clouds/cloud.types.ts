export type CloudVisibilityValue = 'public' | 'private';

export type CloudMediaKindValue = 'IMAGE' | 'VIDEO';

export type CloudMediaPayload = {
  id: string;
  kind: CloudMediaKindValue;
  url: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
};

export type CloudMediaRecordLike = {
  id: string;
  kind: string;
  status: string;
  url: string;
  mimeType: string;
  sizeBytes: bigint | number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  deletedAt: Date | null;
};

export function mapCloudMedia(
  media?: CloudMediaRecordLike | null,
): CloudMediaPayload | null {
  if (!media || media.status !== 'READY' || media.deletedAt !== null) {
    return null;
  }

  return {
    id: media.id,
    kind: media.kind === 'VIDEO' ? 'VIDEO' : 'IMAGE',
    url: media.url,
    mimeType: media.mimeType,
    sizeBytes: Number(media.sizeBytes),
    width: media.width,
    height: media.height,
    durationMs: media.durationMs,
  };
}

export type PresignCloudMediaInput = {
  kind?: string;
  mimeType?: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
  durationMs?: number;
};

export type PresignCloudMediaResponse = {
  ok: true;
  mediaId: string;
  uploadUrl: string;
  publicUrl: string;
  storageKey: string;
  expiresAt: string;
};

export type CloudInvitePayload = {
  token: string;
  cloudId: string;
  cloud: {
    id: string;
    title: string;
    duration: string;
    createdAt: string;
    authorId: string;
    visibility: CloudVisibilityValue;
  };
};

export type CloudAuthorPayload = {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  location: string | null;
};

export type CloudMessageReactionPayload = {
  id: string;
  emoji: string;
  userId: string;
  user: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
  };
  createdAt: string;
};

export type CloudMessageReplyPayload = {
  id: string;
  sender: string;
  content: string | null;
};

export type CloudMessageAuthorPayload = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
};

export type CloudMention = {
  userId: string;
  username: string;
  start: number;
  end: number;
};

export type CloudMessagePayload = {
  id: string;
  cloudId: string;
  senderId: string;
  type: 'text' | 'audio' | 'image' | 'link' | 'system';
  content: string | null;
  mentions: CloudMention[];
  mediaUrl: string | null;
  isSticker: boolean;
  isPinned: boolean;
  clientMessageId: string | null;
  replyToMessageId: string | null;
  createdAt: string;
  updatedAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  sender: CloudMessageAuthorPayload;
  replyTo: CloudMessageReplyPayload | null;
  reactions: CloudMessageReactionPayload[];
};

export type CloudFeedPreview = {
  id: string;
  text: string;
  author: Pick<CloudAuthorPayload, 'id' | 'name' | 'username' | 'avatarUrl'>;
};

export type CloudPayload = {
  feedPreview?: CloudFeedPreview[];
  id: string;
  acceptingMembers: boolean;
  title: string;
  description: string | null;
  duration: string;
  editCount: number;
  visibility: CloudVisibilityValue;
  status: string;
  createdAt: string;
  startedAt: string | null;
  updatedAt: string;
  endedAt: string | null;
  scheduledAt: string | null;
  authorId: string;
  author: CloudAuthorPayload;
  hypesCount: number;
  hyped?: boolean;
  membersCount: number;
  participantsCount: number;
  originCloud?: { id: string; title: string } | null;
  members: Array<{
    id: string;
    userId: string;
    role: string;
    user: {
      id: string;
      profile: {
        displayName: string;
        username: string;
        avatarUrl: string | null;
      };
    };
  }>;
  participantProfiles: Array<{
    id: string;
    name: string;
    username: string;
    avatarUrl: string | null;
  }>;
  media: CloudMediaPayload | null;
  href: string;
};

export type CreateCloudInput = {
  title?: string;
  description?: string;
  duration?: string;
  visibility?: CloudVisibilityValue;
  originCloudId?: string;
  scheduledAt?: string;
  mediaId?: string;
};

export type TrendingTopicPayload = {
  id: string;
  name: string;
};

export type UpdateCloudInput = {
  title?: string;
  duration?: string;
  description?: string;
};

export type ListCloudMessagesQuery = {
  take?: number;
  before?: string;
  after?: string;
  fromStart?: boolean;
};

export type CreateCloudMessageInput = {
  type: 'text' | 'audio' | 'image' | 'link';
  content?: string;
  mentions?: CloudMention[];
  mediaUrl?: string;
  isSticker?: boolean;
  clientMessageId?: string;
  replyToMessageId?: string;
};
