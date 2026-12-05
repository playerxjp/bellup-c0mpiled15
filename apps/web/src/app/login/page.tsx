import { headers } from "next/headers";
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

  if (session) {
    return (
      <main>
        <h1>ログイン中</h1>
        <p>
          ログイン中のメールアドレス: <strong>{session.user.email}</strong>
        </p>
        <LogoutButton />
      </main>
    );
  }

  return (
    <main>
      <h1>ログイン</h1>
      <p>bellup を使うには、メールアドレスとパスワードでログインしてください。</p>
      <LoginForm next={next} />
    </main>
  );
}
