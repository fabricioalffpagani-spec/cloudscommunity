export type PresignSparkMediaInput = {
  mimeType?: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
  durationMs?: number;
};

export type PresignSparkMediaResponse = {
  ok: true;
  mediaId: string;
  uploadUrl: string;
  publicUrl: string;
  storageKey: string;
  expiresAt: string;
};

export type CreateSparkInput = {
  roomId?: string;
  mediaId?: string;
  caption?: string;
};

export type SparkAuthorPayload = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
};

export type SparkMediaPayload = {
  id: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  durationMs: number;
};

export type SparkPayload = {
  id: string;
  caption: string | null;
  createdAt: string;
  author: SparkAuthorPayload;
  media: SparkMediaPayload;
  hypesCount: number;
  commentsCount: number;
  sharesCount: number;
  isHypedByMe: boolean;
};

export type ListSparksQuery = {
  reposted?: boolean;
  mine?: boolean;
  authorId?: string;
  cursor?: string;
  offset?: number;
  limit?: number;
};

export type ListSparksResponse = {
  ok: true;
  sparks: SparkPayload[];
  nextCursor: string | null;
  hasMore: boolean;
};

export type ToggleSparkHypeResponse = {
  ok: true;
  hyped: boolean;
  hypesCount: number;
};
