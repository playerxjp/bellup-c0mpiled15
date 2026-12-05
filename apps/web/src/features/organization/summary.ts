export type OrganizationSummary = {
  name: string;
  memberCount: number;
};

/** チーム一覧に表示する1行。メンバーがいないチームはそれと分かるようにする。 */
export function formatOrganizationSummary({ name, memberCount }: OrganizationSummary): string {
  if (memberCount === 0) return `${name}（メンバーなし）`;
  return `${name}（メンバー ${memberCount} 人）`;
}
