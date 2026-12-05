import { headers } from "next/headers";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isSameEmail, loadInvitationForAcceptance } from "@/features/invitation/accept";
import { UNUSABLE_INVITATION_MESSAGE } from "@/features/invitation/messages";
import { auth } from "@/server/auth";
import { prisma } from "@/server/db";
import { LogoutButton } from "../../login/logout-button";
import { JoinButton } from "./join-button";
import { SignUpForm } from "./sign-up-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "招待 | bellup" };

// 招待を受けるページ（docs/designdoc/admin-console.md の「画面」の /invite/<id>）。ログイン前でも開ける。
// 招待の id を知っている人だけが開くので、見せるのはチーム名と招待されたメールアドレスだけにする。
export default async function InvitePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const invitation = await loadInvitationForAcceptance(prisma, id, new Date());
  const session = await auth.api.getSession({ headers: await headers() });

  return (
    <>
      {/* ログイン中のメールアドレスと「ログアウト」は本文に出すので、ヘッダーには渡さない */}
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-sm flex-col px-4 py-10 sm:py-16">
        <Card>
          {invitation.status === "unusable" ? (
            <>
              <CardHeader>
                <CardTitle>
                  <h1 className="text-xl">招待</h1>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Alert variant="destructive">
                  <AlertDescription>{UNUSABLE_INVITATION_MESSAGE}</AlertDescription>
                </Alert>
              </CardContent>
            </>
          ) : (
            <>
              <CardHeader>
                <CardTitle>
                  <h1 className="text-xl break-all">{invitation.organizationName}に招待されています</h1>
                </CardTitle>
                <CardDescription>
                  <p className="break-all">
                    招待されたメールアドレス: <strong>{invitation.email}</strong>
                  </p>
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4">
                {!session ? (
                  <>
                    <SignUpForm invitationId={id} email={invitation.email} />
                    <Button asChild variant="link" className="justify-self-center">
                      <Link href={`/login?next=/invite/${encodeURIComponent(id)}`}>
                        すでにアカウントがある場合はログイン
                      </Link>
                    </Button>
                  </>
                ) : isSameEmail(session.user.email, invitation.email) ? (
                  <JoinButton invitationId={id} organizationName={invitation.organizationName} />
                ) : (
                  <>
                    <Alert>
                      <AlertDescription>
                        <p className="break-all">
                          招待されたメールアドレス（{invitation.email}）でログインし直してください
                        </p>
                      </AlertDescription>
                    </Alert>
                    <p className="text-sm break-all text-muted-foreground">
                      ログイン中のメールアドレス: <strong>{session.user.email}</strong>
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                      <LogoutButton />
                    </div>
                  </>
                )}
              </CardContent>
            </>
          )}
        </Card>
      </main>
    </>
  );
}
