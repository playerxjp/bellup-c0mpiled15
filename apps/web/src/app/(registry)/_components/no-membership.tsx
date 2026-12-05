import { Card, CardContent } from "@/components/ui/card";

// 所属している組織が 1 つもないとき（requireRegistryPageContext が null）にページが表示する

export function NoMembership() {
  return (
    <main className="mx-auto w-full max-w-md">
      <Card>
        <CardContent>
          <p className="text-sm text-muted-foreground">組織に所属していません</p>
        </CardContent>
      </Card>
    </main>
  );
}
