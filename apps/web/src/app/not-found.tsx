import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { defineMessages } from "@/i18n/messages";
import { getMessages } from "@/i18n/server";

const notFoundMessages = defineMessages({
  ja: {
    title: "ページが見つかりません",
    description: "URL が正しいか確かめてください。",
    backToTop: "トップへ戻る",
  },
  en: {
    title: "Page not found",
    description: "Check that the URL is correct.",
    backToTop: "Back to top",
  },
});

// 存在しないページと notFound() の画面。所属していないチームなど、存在を明かさないものも同じ画面にする。
export default async function NotFound() {
  const t = await getMessages(notFoundMessages);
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
          <CardFooter>
            <Button asChild variant="outline">
              <Link href="/">{t.backToTop}</Link>
            </Button>
          </CardFooter>
        </Card>
      </main>
    </>
  );
}
