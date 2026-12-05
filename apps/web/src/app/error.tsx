"use client";

import { useEffect } from "react";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { useMessages } from "@/i18n/client";
import { defineMessages } from "@/i18n/messages";

const errorMessages = defineMessages({
  ja: {
    title: "問題が発生しました",
    description: "時間をおいてもう一度お試しください。",
    errorId: "エラー ID:",
    retry: "もう一度試す",
  },
  en: {
    title: "Something went wrong",
    description: "Please wait a moment and try again.",
    errorId: "Error ID:",
    retry: "Try again",
  },
});

// 想定外の例外を受け止める画面（AGENTS.md「結果の返し方をそろえる」）。
// 利用者に見せる理由は Server Action の戻り値で返し、ここには来ない。
// 本番では例外の内容は届かず digest だけが届くので、digest でサーバーのログと突き合わせる。
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useMessages(errorMessages);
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
              <h1 className="text-xl">{t.title}</h1>
            </CardTitle>
            <CardDescription>
              <p>{t.description}</p>
            </CardDescription>
          </CardHeader>
          {digest && (
            <CardContent>
              <p className="text-sm text-muted-foreground">
                {t.errorId} <code className="font-mono break-all text-foreground">{digest}</code>
              </p>
            </CardContent>
          )}
          <CardFooter>
            <Button type="button" onClick={() => retry()}>
              {t.retry}
            </Button>
          </CardFooter>
        </Card>
      </main>
    </>
  );
}
