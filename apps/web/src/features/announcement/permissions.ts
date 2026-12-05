import type { Role } from "@/server/auth/guard";

/** お知らせを投稿できるロール。画面の表示と Server Action の認可の両方で使う */
export const ANNOUNCEMENT_POSTER_ROLES: Role[] = ["owner"];

export function canPostAnnouncement(role: string): boolean {
  return (ANNOUNCEMENT_POSTER_ROLES as string[]).includes(role);
}
