import type { CandidateProject, Db, MatchCandidates, ProjectChoice, ReplyContext } from "./types";

export type MatchableContact = {
  id: string;
  name: string;
  /** 小文字にそろえて保存されている */
  email: string | null;
};

/** 返信対象からメールアドレスを取り出す。前後の記号（`<>`・句読点など）は含めない */
const EMAIL_PATTERN = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

const WHITESPACE = /\s+/gu;

function removeWhitespace(value: string): string {
  return value.replace(WHITESPACE, "");
}

/** 返信対象に含まれるメールアドレス（小文字）が最初に現れる位置 */
function emailPositions(text: string): Map<string, number> {
  const positions = new Map<string, number>();
  for (const match of text.matchAll(EMAIL_PATTERN)) {
    const email = match[0].toLowerCase();
    if (!positions.has(email)) positions.set(email, match.index);
  }
  return positions;
}

/** 位置が最も小さい相手。同じ位置なら一致した長さが長い方、それも同じなら `contacts` で先の方 */
function pickFirst<T>(hits: { contact: T; index: number; length: number }[]): T | null {
  let best: { contact: T; index: number; length: number } | null = null;
  for (const hit of hits) {
    if (!best || hit.index < best.index || (hit.index === best.index && hit.length > best.length)) {
      best = hit;
    }
  }
  return best?.contact ?? null;
}

/**
 * 返信対象に含まれる相手を決まった規則で選ぶ（純粋な関数）。
 * 1. メールアドレスで照合（大文字・小文字は区別しない）
 * 2. 見つからなければ、名前（空白を除いて比べる）が返信対象に含まれるかで照合
 * 3. 複数一致したら、返信対象の中で最初に現れる相手
 * 一致しなければ null。
 */
export function findMatchedContact<T extends MatchableContact>(text: string, contacts: readonly T[]): T | null {
  const emails = emailPositions(text);
  const byEmail = pickFirst(
    contacts.flatMap((contact) => {
      if (!contact.email) return [];
      const email = contact.email.toLowerCase();
      const index = emails.get(email);
      return index === undefined ? [] : [{ contact, index, length: email.length }];
    }),
  );
  if (byEmail) return byEmail;

  const compactText = removeWhitespace(text);
  return pickFirst(
    contacts.flatMap((contact) => {
      const name = removeWhitespace(contact.name);
      if (name === "") return [];
      const index = compactText.indexOf(name);
      return index === -1 ? [] : [{ contact, index, length: name.length }];
    }),
  );
}

/**
 * 組織の相手から返信対象の相手を照合し、その相手の案件と資料を読み込む。`organizationId` の組織のものだけを使う。
 * 一致する相手がいない、またはその相手に案件がなければ null。
 */
export async function loadMatchCandidates(
  db: Db,
  organizationId: string,
  text: string,
): Promise<MatchCandidates | null> {
  const contacts = await db.contact.findMany({
    where: { organizationId },
    select: {
      id: true,
      name: true,
      title: true,
      email: true,
      client: { select: { id: true, name: true } },
    },
    // 同姓同名で区別できないときに結果が毎回変わらないよう、古い順に並べる
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  const contact = findMatchedContact(text, contacts);
  if (!contact) return null;

  const projects = await db.project.findMany({
    where: { organizationId, contacts: { some: { contactId: contact.id } } },
    select: {
      id: true,
      name: true,
      summary: true,
      sources: {
        where: { organizationId },
        select: { id: true, kind: true, name: true, body: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  if (projects.length === 0) return null;

  return {
    client: { id: contact.client.id, name: contact.client.name },
    contact: { id: contact.id, name: contact.name, title: contact.title },
    projects,
  };
}

// --- 仮の案件（docs/designdoc/provisional-reply.md の「型と関数」）。中身は #54 で実装する ---

/**
 * 組織の相手から返信対象の相手を照合し、照合の結果を返す。`organizationId` の組織のものだけを使う。
 * 相手が一致し案件が 1 件以上なら `matched`、案件が 0 件なら `contact_only`、一致しなければ `unknown`。
 */
export async function loadReplyContext(_db: Db, _organizationId: string, _text: string): Promise<ReplyContext> {
  throw new Error("not implemented");
}

/** 「既存の案件を選ぶ」の候補。`organizationId` の組織のすべての案件（クライアント名・案件名の順） */
export async function loadProjectChoices(_db: Db, _organizationId: string): Promise<ProjectChoice[]> {
  throw new Error("not implemented");
}

/** 「既存の案件を選ぶ」で選んだ案件と資料、そのクライアント。`organizationId` の組織の案件でなければ null */
export async function loadOrganizationProject(
  _db: Db,
  _organizationId: string,
  _projectId: string,
): Promise<(CandidateProject & { client: { id: string; name: string } }) | null> {
  throw new Error("not implemented");
}
