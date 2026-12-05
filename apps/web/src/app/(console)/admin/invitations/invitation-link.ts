import { invitationPath } from "@/features/admin/invitations";

/** 招待のリンク（`<origin>/invite/<id>`）。ブラウザーで開いているオリジンを使う */
export function invitationUrl(id: string): string {
  return `${window.location.origin}${invitationPath(id)}`;
}
