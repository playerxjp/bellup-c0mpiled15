"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { MemberRole } from "@/features/admin/schema";
import { changeMemberRole, removeMember } from "./actions";
import { removalMessage, removeConfirmMessage, roleChangeMessage } from "./messages";

// メンバーの行の操作（役割を変える・外す）。出すかどうかはページが features/admin/members.ts の規則で決める。
// 自分の役割を下げるときと外すときは確認のダイアログを出す（docs/designdoc/admin-console.md の「画面」）。

const ROLE_RANK: Record<MemberRole, number> = { owner: 0, admin: 1, member: 2 };

type Props = {
  member: { id: string; name: string; role: MemberRole };
  isSelf: boolean;
  /** 選べる役割（いまの役割を含む）。空なら役割の欄を出さない */
  roleOptions: MemberRole[];
  /** 役割を変えられない理由 */
  roleLockedMessage: string | null;
  canRemove: boolean;
  /** 外せない理由 */
  removalLockedMessage: string | null;
};

export function MemberActions({
  member,
  isSelf,
  roleOptions,
  roleLockedMessage,
  canRemove,
  removalLockedMessage,
}: Props) {
  const router = useRouter();
  const selectId = useId();
  const [role, setRole] = useState<MemberRole>(member.role);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const lowersSelf = isSelf && ROLE_RANK[role] > ROLE_RANK[member.role];

  function saveRole() {
    setMessage(null);
    startTransition(async () => {
      const result = await changeMemberRole({ memberId: member.id, role });
      setConfirmOpen(false);
      if (!result.ok) {
        setMessage(roleChangeMessage(result.reason));
        return;
      }
      // 自分を member にすると管理画面を開けなくなるので、トップに移る
      if (isSelf && role === "member") router.replace("/");
      else router.refresh();
    });
  }

  function remove() {
    setMessage(null);
    startTransition(async () => {
      const result = await removeMember({ memberId: member.id });
      if (!result.ok) setMessage(removalMessage(result.reason));
      else router.refresh();
    });
  }

  return (
    <div className="grid gap-2 sm:justify-items-end">
      {roleOptions.length > 0 && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (lowersSelf) setConfirmOpen(true);
            else saveRole();
          }}
        >
          <Label htmlFor={selectId} className="sr-only">
            {member.name}さんの役割
          </Label>
          <NativeSelect
            id={selectId}
            value={role}
            onChange={(event) => setRole(event.target.value as MemberRole)}
            disabled={pending}
          >
            {roleOptions.map((option) => (
              <NativeSelectOption key={option} value={option}>
                {option}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <Button type="submit" variant="outline" disabled={pending || role === member.role}>
            保存
          </Button>
        </form>
      )}
      {canRemove && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button type="button" variant="destructive" disabled={pending}>
              外す
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{removeConfirmMessage(member.name)}</AlertDialogTitle>
              <AlertDialogDescription>外した人は、このチームのデータを見られなくなります。</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>キャンセル</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={remove}>
                外す
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>自分の役割を {role} に変えますか</AlertDialogTitle>
            <AlertDialogDescription>
              {role === "member" ? "管理画面を開けなくなります" : "owner だけができる操作をできなくなります"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>キャンセル</AlertDialogCancel>
            <Button type="button" onClick={saveRole} disabled={pending}>
              変える
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {roleLockedMessage && <p className="text-sm text-muted-foreground">{roleLockedMessage}</p>}
      {removalLockedMessage && <p className="text-sm text-muted-foreground">{removalLockedMessage}</p>}
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  );
}
