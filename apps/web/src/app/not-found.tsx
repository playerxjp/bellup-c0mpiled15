import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

// 存在しないページと notFound() の画面。所属していないチームなど、存在を明かさないものも同じ画面にする。
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-col px-4 py-10 sm:py-16">
        <Card>
          <CardHeader>
            <CardTitle>
              <h1 className="text-xl">ページが見つかりません</h1>
            </CardTitle>
            <CardDescription>
              <p>URL が正しいか確かめてください。</p>
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button asChild variant="outline">
              <Link href="/">トップへ戻る</Link>
            </Button>
          </CardFooter>
        </Card>
      </main>
    </>
  );
}
