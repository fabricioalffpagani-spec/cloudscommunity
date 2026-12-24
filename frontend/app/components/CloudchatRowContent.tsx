import { UserAvatar } from "./session-user";

export function CloudchatRowContent({ title, author, imageUrl, detail }: {
  title: string;
  author: { id: string; displayName: string; username: string; avatarUrl: string | null };
  imageUrl?: string;
  detail: string;
}) {
  return (
    <>
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" loading="lazy" decoding="async" className="size-11 shrink-0 rounded-md object-cover" />
      ) : <UserAvatar size={44} user={author} />}
      <span className="min-w-0 flex-1">
        <span className="block whitespace-normal text-[15px] font-semibold [overflow-wrap:anywhere]">{title}</span>
        <span className="block truncate text-sm text-white/75">{author.username ? `@${author.username}` : author.displayName}</span>
      </span>
      <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-fuchsia-300">{detail}</span>
    </>
  );
}
