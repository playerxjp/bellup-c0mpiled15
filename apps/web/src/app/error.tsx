"use client";

import { useEffect } from "react";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

// 想定外の例外を受け止める画面（AGENTS.md「結果の返し方をそろえる」）。
// 利用者に見せる理由は Server Action の戻り値で返し、ここには来ない。
// 本番では例外の内容は届かず digest だけが届くので、digest でサーバーのログと突き合わせる。
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;

  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-col px-4 py-10 sm:py-16">
        <Card>
          <CardHeader>
            <CardTitle>
              <h1 className="text-xl">問題が発生しました</h1>
            </CardTitle>
            <CardDescription>
              <p>時間をおいてもう一度お試しください。</p>
            </CardDescription>
          </CardHeader>
          {digest && (
            <CardContent>
              <p className="text-sm text-muted-foreground">
                エラー ID: <code className="font-mono break-all text-foreground">{digest}</code>
              </p>
            </CardContent>
          )}
          <CardFooter>
            <Button type="button" onClick={() => retry()}>
              もう一度試す
            </Button>
          </CardFooter>
        </Card>
      </main>
    </>
  );
}
