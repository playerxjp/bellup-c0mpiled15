import { headers } from "next/headers";
import { SiteHeader } from "@/components/site-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveNextPath } from "@/features/login/next-path";
import { auth } from "@/server/auth";
import { LoginForm } from "./login-form";
import { LogoutButton } from "./logout-button";

export const metadata = { title: "ログイン | bellup" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const next = resolveNextPath((await searchParams).next);
  const session = await auth.api.getSession({ headers: await headers() });

  // ログイン中のメールアドレスと「ログアウト」は本文に出すので、ヘッダーには渡さない
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-sm flex-col px-4 py-10 sm:py-16">
        {session ? (
          <Card>
            <CardHeader>
              <CardTitle>
                <h1 className="text-xl">ログイン中</h1>
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <p className="text-sm break-all">
                ログイン中のメールアドレス: <strong>{session.user.email}</strong>
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <LogoutButton />
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>
                <h1 className="text-xl">ログイン</h1>
              </CardTitle>
              <CardDescription>
                <p>bellup を使うには、メールアドレスとパスワードでログインしてください。</p>
              </CardDescription>
            </CardHeader>
            <CardContent>
              <LoginForm next={next} />
            </CardContent>
          </Card>
        )}
      </main>
    </>
  );
}
