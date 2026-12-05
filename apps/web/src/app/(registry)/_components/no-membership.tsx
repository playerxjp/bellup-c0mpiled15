// 所属している組織が 1 つもないとき（requireRegistryPageContext が null）にページが表示する

export function NoMembership() {
  return (
    <main>
      <p>組織に所属していません</p>
    </main>
  );
}
