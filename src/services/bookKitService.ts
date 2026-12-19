/**
 * Integrace s Unicorn uuBookKit pro stahování a offline čtení
 * reálných univerzitních učebnic studenta.
 *
 * Každá učebnice v ekosystému Unicorn běží na bázi uuBookKit s unikátním AWID:
 * https://uuapp.plus4u.net/uu-bookkit-maing01/<awid>/
 */

import type { Textbook, TextbookChapter } from '../types/models';
import { textbookService } from './textbookService';

export type BookUrlParsed = {
  baseUri: string;
  awid: string;
  pageCode?: string | null;
};

export type DiscoveredBookLink = {
  awid: string;
  baseUri: string;
  subjectId?: string;
  subjectName?: string;
  subjectCode?: string;
  titleHint?: string;
};

/**
 * Předpřipravené reálné univerzitní učebnice Unicorn University (uuBookKit AWID katalog)
 */
export const KNOWN_UNICORN_BOOKS = [
  {
    awid: '8962d5830fac414698f0d1ade5b2ca2c',
    subjectCode: 'BSD',
    subjectName: 'Backend Systems Development & Vývoj aplikací',
    baseUri: 'https://uuapp.plus4u.net/uu-bookkit-maing01/8962d5830fac414698f0d1ade5b2ca2c/',
    startPage: '59871216',
    title: 'Backend Systems & Architecture (uuBookKit)',
  },
];

/**
 * Parsuje odkaz na uuBookKit nebo přímo 32-znakový hex AWID.
 * Podporuje všechny produkční Plus4U uuBookKit URL formáty:
 * - https://uuapp.plus4u.net/uu-bookkit-maing01/<awid>/...
 * - https://uuos9.plus4u.net/uu-bookkitg01-main/<tid>-<awid>/...
 * - https://plus4u.net/ues/ses/book/<awid>...
 * - čistý 32-znakový hex kód
 */
export function parseBookUrl(urlOrAwid: string): BookUrlParsed | null {
  if (!urlOrAwid) return null;
  const str = urlOrAwid.trim();

  // 1. Čistý 32-znakový hex awid
  if (/^[0-9a-fA-F]{32}$/.test(str)) {
    const awid = str.toLowerCase();
    return {
      awid,
      baseUri: `https://uuapp.plus4u.net/uu-bookkit-maing01/${awid}/`,
      pageCode: null,
    };
  }

  // 2. Standardní URL uu-bookkit-maing01 nebo uu-bookkitg01-main (včetně tid-awid)
  const m = str.match(
    /^(https:\/\/[^/\s"'`<>]+\/uu-bookkit(?:-maing01|g01-main)\/(?:[0-9a-fA-F]{16,32}-)?([0-9a-fA-F]{32}))(\/[^?#\s"'`<>]*)?(\?[^#\s"'`<>]*)?/i
  );
  if (m && m[1] && m[2]) {
    const awid = m[2].toLowerCase();
    const query = new URLSearchParams(m[4] ?? '');
    const pageCode = query.get('code') || query.get('page');
    // Zachováme originální host a gateway (např. uuapp.plus4u.net/uu-bookkit-maing01/<awid>/)
    const baseUri = m[1].replace(/\/?$/, '/');
    return {
      baseUri,
      awid,
      pageCode,
    };
  }

  // 3. Zkrácený Plus4U UES odkaz obsahující 32-hex AWID
  const uesMatch = str.match(/https:\/\/[^/\s"'`<>]*plus4u\.net\/[^\s"'`<>]*?([0-9a-fA-F]{32})/i);
  if (uesMatch && uesMatch[1]) {
    const awid = uesMatch[1].toLowerCase();
    return {
      awid,
      baseUri: `https://uuapp.plus4u.net/uu-bookkit-maing01/${awid}/`,
      pageCode: null,
    };
  }

  return null;
}

/**
 * Automaticky vyextrahuje všechny odkazy na uuBookKit a AWID kódy
 * z libovolně dlouhého zkopírovaného textu, JSON objektu nebo HTML kódu studijního portálu.
 */
export function extractAllBookUrls(textOrHtml: string): BookUrlParsed[] {
  if (!textOrHtml) return [];
  const regex =
    /(?:https:\/\/[^/\s"'`<>]+\/uu-bookkit(?:-maing01|g01-main)\/(?:[0-9a-fA-F]{16,32}-)?([0-9a-fA-F]{32})|[0-9a-fA-F]{32})/gi;
  const found = new Map<string, BookUrlParsed>();
  let m;
  while ((m = regex.exec(textOrHtml)) !== null) {
    const fullMatch = m[0];
    const parsed = parseBookUrl(fullMatch);
    if (parsed && !found.has(parsed.awid)) {
      found.set(parsed.awid, parsed);
    }
  }
  return Array.from(found.values());
}

/**
 * Prohledá surové JSON entity (z uuStudyEngine / uuDwRecord) a najde všechny
 * odkazy na uuBookKit učebnice přiřazené ke studijním skupinám / předmětům.
 */
export function discoverBookLinksInEntities(
  entities: any[],
  groupNameByOid?: Map<string, string>
): DiscoveredBookLink[] {
  const discovered = new Map<string, DiscoveredBookLink>();
  if (!Array.isArray(entities)) return [];

  for (const entity of entities) {
    if (!entity || typeof entity !== 'object') continue;
    const rawJson = JSON.stringify(entity);
    if (!rawJson.toLowerCase().includes('bookkit')) continue;

    const urls = extractAllBookUrls(rawJson);
    const groupOid = entity.studyGroupOid || entity.oid;
    const subjectName =
      (groupOid && groupNameByOid?.get(groupOid)) ||
      (typeof entity.name === 'string' ? entity.name : undefined);

    for (const u of urls) {
      if (!discovered.has(u.awid)) {
        discovered.set(u.awid, {
          awid: u.awid,
          baseUri: u.baseUri,
          subjectId: groupOid,
          subjectName,
          titleHint: typeof entity.name === 'string' ? entity.name : undefined,
        });
      }
    }
  }

  return Array.from(discovered.values());
}

/**
 * Text v aktuálním jazyce z LSI objektu { en: "...", cs: "..." }.
 */
export function lsi(value: any, language = 'cs'): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    return value[language] ?? value.cs ?? value.en ?? Object.values(value)[0] ?? '';
  }
  return String(value);
}

/**
 * Dekóduje HTML/UU5 entity a vyčistí značky do čitelného textu.
 */
function cleanUu5MarkupToText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<uu5string\s*\/?>/gi, '')
    .replace(/<UU5\.Bricks\.(?:Li|Tr|Dt|Dd)[^>]*>/gi, '\n• ')
    .replace(/<UU5\.Bricks\.(?:P|Div|Blockquote|Header)[^>]*>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

/**
 * Vyextrahuje strukturované sekce z libovolného formátu uuBookKit stránky:
 * - uu5string s <UU5.Bricks.Section> / <UU5.RichText.Block> / <UU5.Bricks.Panel>
 * - uu5json / pole částí stránky (page.body / page.content / page.sectionList)
 */
export function parseUu5Sections(
  rawInput: any
): { heading: string; body: string; codeSnippet?: string; tip?: string }[] {
  if (!rawInput) return [];

  // 1. Pokud je vstup pole bloků (např. uuBookKit g01 / uu5json array nebo body array)
  if (Array.isArray(rawInput)) {
    const merged: { heading: string; body: string; codeSnippet?: string; tip?: string }[] = [];
    for (const part of rawInput) {
      if (typeof part === 'string') {
        merged.push(...parseUu5Sections(part));
      } else if (part && typeof part === 'object') {
        const subContent =
          part.content ?? part.uu5string ?? part.body ?? part.text ?? part.props?.content ?? JSON.stringify(part);
        const partHeader = lsi(part.header ?? part.title ?? part.name ?? part.props?.header);
        const parsedSub = parseUu5Sections(subContent);
        if (partHeader && parsedSub.length === 1 && parsedSub[0] && parsedSub[0].heading.startsWith('Kapitola')) {
          parsedSub[0].heading = partHeader;
        }
        merged.push(...parsedSub);
      }
    }
    if (merged.length > 0) return merged;
  }

  // 2. Pokud je vstup objekt (např. LSI nebo wrapper { content: "..." })
  if (typeof rawInput === 'object') {
    const inner =
      rawInput.content ??
      rawInput.uu5string ??
      rawInput.body ??
      rawInput.cs ??
      rawInput.en ??
      JSON.stringify(rawInput);
    return parseUu5Sections(inner);
  }

  const rawUu5 = String(rawInput);
  const unescaped = rawUu5.replace(/\\"/g, '"').replace(/\\n/g, '\n');
  const sections: { heading: string; body: string; codeSnippet?: string; tip?: string }[] = [];

  // A) Explicitní <UU5.Bricks.Section header="..."> nebo <UuContentKit.Bricks.Section header="...">
  const sectionRegex =
    /<(?:UU5\.Bricks\.Section|UuContentKit\.Bricks\.Section|UU5\.Bricks\.Panel)[^>]*header="([^"]+)"[^>]*>([\s\S]*?)<\/(?:UU5\.Bricks\.Section|UuContentKit\.Bricks\.Section|UU5\.Bricks\.Panel)>/gi;
  let match;
  while ((match = sectionRegex.exec(unescaped)) !== null) {
    const header = cleanUu5MarkupToText(match[1] || '');
    const rawBody = match[2] || '';

    // Detekce kódu (<UU5.Bricks.Code>, <Uu5CodeKit.Code>, <pre><code>)
    let codeSnippet: string | undefined;
    const codeMatch = rawBody.match(
      /<(?:UU5\.Bricks\.Code|Uu5CodeKit\.Code|UU5\.CodeKit\.CodeViewer|code|pre)[^>]*>([\s\S]*?)<\/(?:UU5\.Bricks\.Code|Uu5CodeKit\.Code|UU5\.CodeKit\.CodeViewer|code|pre)>/i
    );
    if (codeMatch && codeMatch[1]) {
      codeSnippet = cleanUu5MarkupToText(codeMatch[1]);
    }

    // Detekce tipu / upozornění (<UU5.Bricks.Alert>, <UuContentKit.Bricks.BlockInfo>)
    let tip: string | undefined;
    const alertMatch = rawBody.match(
      /<(?:UU5\.Bricks\.Alert|UuContentKit\.Bricks\.Block\w*)[^>]*>([\s\S]*?)<\/(?:UU5\.Bricks\.Alert|UuContentKit\.Bricks\.Block\w*)>/i
    );
    if (alertMatch && alertMatch[1]) {
      tip = cleanUu5MarkupToText(alertMatch[1]);
    }

    const bodyWithoutCode = rawBody
      .replace(
        /<(?:UU5\.Bricks\.Code|Uu5CodeKit\.Code|UU5\.CodeKit\.CodeViewer|code|pre)[\s\S]*?<\/(?:UU5\.Bricks\.Code|Uu5CodeKit\.Code|UU5\.CodeKit\.CodeViewer|code|pre)>/gi,
        ''
      );
    const cleanBody = cleanUu5MarkupToText(bodyWithoutCode);

    if (header && (cleanBody || codeSnippet)) {
      sections.push({
        heading: header,
        body: cleanBody || 'Ukázka kódu a podrobnosti v sekci.',
        codeSnippet,
        tip,
      });
    }
  }

  // B) Pokud nejsou v uu5stringu přímo Section tagy, zkusíme vytáhnout bloky a odstavce
  if (sections.length === 0) {
    let globalCodeSnippet: string | undefined;
    const codeMatch = unescaped.match(
      /<(?:UU5\.Bricks\.Code|Uu5CodeKit\.Code|UU5\.CodeKit\.CodeViewer|code|pre)[^>]*>([\s\S]*?)<\/(?:UU5\.Bricks\.Code|Uu5CodeKit\.Code|UU5\.CodeKit\.CodeViewer|code|pre)>/i
    );
    if (codeMatch && codeMatch[1]) {
      globalCodeSnippet = cleanUu5MarkupToText(codeMatch[1]);
    }

    const stripped = cleanUu5MarkupToText(
      unescaped.replace(
        /<(?:UU5\.Bricks\.Code|Uu5CodeKit\.Code|UU5\.CodeKit\.CodeViewer|code|pre)[\s\S]*?<\/(?:UU5\.Bricks\.Code|Uu5CodeKit\.Code|UU5\.CodeKit\.CodeViewer|code|pre)>/gi,
        ''
      )
    );

    const paragraphs = stripped
      .split(/\n\n+/)
      .map((p) => p.trim())
      .filter((p) => p.length > 15);

    if (paragraphs.length > 0) {
      paragraphs.forEach((p, idx) => {
        sections.push({
          heading: idx === 0 ? 'Úvod a přehled' : `Sekce ${idx + 1}`,
          body: p,
          codeSnippet: idx === 0 ? globalCodeSnippet : undefined,
        });
      });
    } else if (stripped || globalCodeSnippet) {
      sections.push({
        heading: 'Obsah kapitoly',
        body: stripped || 'Obsah kapitoly obsahuje ukázku kódu.',
        codeSnippet: globalCodeSnippet,
      });
    }
  }

  return sections;
}

/**
 * Sestaví seřazený seznam stránek podle vazeb previous/next v itemMap.
 */
export function toPageList(structure: any, language = 'cs'): { code: string; title: string; indent: number }[] {
  const map = structure?.itemMap ?? {};
  const codes = Object.keys(map);
  const ordered: string[] = [];
  const seen = new Set<string>();

  // Začátek řetězu: stránka bez předchozí v mapě
  let code = codes.find((c) => !map[c]?.previous || !map[map[c].previous]);
  while (code && map[code] && !seen.has(code)) {
    seen.add(code);
    ordered.push(code);
    code = map[code].next;
  }

  // Doplnění zbývajících stránek
  codes.filter((c) => !seen.has(c)).forEach((c) => ordered.push(c));

  return ordered
    .filter((c) => map[c]?.visible !== false)
    .map((c) => ({
      code: c,
      title: lsi(map[c]?.label ?? map[c]?.name, language) || '(bez názvu)',
      indent: Number(map[c]?.indent ?? 0),
    }));
}

/**
 * Klient pro volání reálných uuBookKit příkazů (podporuje GET i POST varianty uuBookKit)
 */
export const bookKitService = {
  async callBookCommand(
    baseUri: string,
    command: string,
    dtoIn: Record<string, any> = {},
    token?: string
  ): Promise<any> {
    const normalizedBase = baseUri.replace(/\/?$/, '/');
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    // 1. Nejprve zkusíme GET s query parametry (standard v uuBookKit pro čtecí operace)
    const queryStr = Object.entries(dtoIn)
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&');
    const getUrl = normalizedBase + command + (queryStr ? `?${queryStr}` : '');

    let res = await fetch(getUrl, { method: 'GET', headers });

    // 2. Pokud server vyžaduje POST (HTTP 405 / 400 / 404 na GET), zopakujeme jako POST s JSON dtoIn
    if (!res.ok && (res.status === 405 || res.status === 400 || res.status === 404)) {
      const postUrl = normalizedBase + command;
      const postRes = await fetch(postUrl, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(dtoIn),
      });
      if (postRes.ok) {
        res = postRes;
      }
    }

    if (!res.ok) {
      throw new Error(`Chyba uuBookKit ${command} (HTTP ${res.status})`);
    }

    const data = await res.json();
    if (data?.uuAppErrorMap && Object.keys(data.uuAppErrorMap).length > 0) {
      const firstErr = Object.values(data.uuAppErrorMap)[0] as any;
      if (firstErr?.type === 'error') {
        throw new Error(firstErr?.message || `Chyba uuBookKit (${command})`);
      }
    }
    return data;
  },

  /**
   * Načte základní metadata knihy (loadBook / getBook)
   */
  async loadBook(baseUri: string, token?: string): Promise<any> {
    try {
      return await this.callBookCommand(baseUri, 'loadBook', {}, token);
    } catch {
      return await this.callBookCommand(baseUri, 'getBook', {}, token);
    }
  },

  /**
   * Načte strukturu knihy (getBookStructure)
   */
  async getBookStructure(baseUri: string, token?: string): Promise<any> {
    return this.callBookCommand(baseUri, 'getBookStructure', {}, token);
  },

  /**
   * Načte obsah konkrétní stránky knihy (loadPage / getPage)
   */
  async loadPage(baseUri: string, code: string, token?: string): Promise<any> {
    try {
      return await this.callBookCommand(baseUri, 'loadPage', { code }, token);
    } catch {
      return await this.callBookCommand(baseUri, 'getPage', { code }, token);
    }
  },

  /**
   * Stáhne kompletní reálnou učebnici z Unicorn uuBookKit a sestaví model Textbook
   */
  async fetchCompleteBook(
    urlOrAwid: string,
    token?: string,
    onProgress?: (done: number, total: number, title: string) => void
  ): Promise<Textbook> {
    const parsed = parseBookUrl(urlOrAwid);
    if (!parsed) {
      throw new Error('Neplatný odkaz nebo AWID učebnice. Zadej platnou adresu uuBookKit.');
    }

    const { baseUri, awid } = parsed;

    // 1. Načtení informací o knize
    const bookInfo = await this.loadBook(baseUri, token);
    const primaryLanguage = bookInfo.languages?.[0] ?? bookInfo.primaryLanguage ?? 'cs';
    const bookTitle =
      lsi(bookInfo.name ?? bookInfo.title, primaryLanguage) || 'Učebnice Unicorn University';
    const author = 'Unicorn University · uuBookKit';
    const version = `rev.${bookInfo.sys?.rev ?? 1}`;

    // 2. Načtení stromové struktury kapitol
    let pages: { code: string; title: string; indent: number }[] = [];
    try {
      const structure = await this.getBookStructure(baseUri, token);
      pages = toPageList(structure, primaryLanguage);
    } catch (e: any) {
      // Některé uuBookKit instance vracejí itemMap přímo v loadBook.structure
      if (bookInfo?.structure?.itemMap || bookInfo?.itemMap) {
        pages = toPageList(bookInfo.structure ?? bookInfo, primaryLanguage);
      } else {
        console.warn('Nepodařilo se načíst getBookStructure, použije se intro:', e.message);
      }
    }

    const chapters: TextbookChapter[] = [];

    // Pokud je v knize i úvodní stránka (intro) a není v pages, přidáme ji
    const introContent =
      bookInfo?.intro?.content ?? bookInfo?.intro ?? bookInfo?.desc ?? bookInfo?.description;

    if (pages.length === 0) {
      const introSections = parseUu5Sections(introContent);
      chapters.push({
        id: `chap_${awid}_intro`,
        title: 'Úvod a přehled kurzu',
        order: 1,
        readTimeMinutes: Math.max(
          5,
          Math.ceil(introSections.reduce((acc, s) => acc + s.body.length, 0) / 700)
        ),
        summary: `Základní přehled učebnice ${bookTitle}`,
        sections:
          introSections.length > 0
            ? introSections
            : [
              {
                heading: bookTitle,
                body: 'Metadata učebnice byla načtena z uuBookKit. Pro stažení všech stránek kapitol se přihlas svým školním účtem Plus4U.',
              },
            ],
      });
    } else {
      // 3. Stahování jednotlivých reálných stránek z uuBookKit (po dávkách s paralelismem 3)
      const total = Math.min(pages.length, 45);
      const targetPages = pages.slice(0, total);
      const batchSize = 3;

      for (let i = 0; i < targetPages.length; i += batchSize) {
        const chunk = targetPages.slice(i, i + batchSize);
        const chunkResults = await Promise.all(
          chunk.map(async (page, chunkOffset) => {
            const pageIndex = i + chunkOffset;
            if (onProgress) {
              onProgress(pageIndex + 1, total, page.title);
            }
            try {
              const pageData = await this.loadPage(baseUri, page.code, token);
              const rawPageContent =
                pageData?.body ??
                pageData?.content ??
                pageData?.page?.content ??
                pageData?.page?.body ??
                pageData?.sectionList ??
                pageData?.sys?.content ??
                '';
              const sections = parseUu5Sections(rawPageContent);
              const charLen = sections.reduce((acc, s) => acc + s.body.length, 0);

              return {
                id: `chap_${awid}_${page.code}`,
                title: page.title,
                order: pageIndex + 1,
                readTimeMinutes: Math.max(3, Math.ceil(charLen / 750)),
                summary:
                  sections[0]?.body?.slice(0, 180) ||
                  `Kapitola ${pageIndex + 1}: ${page.title}`,
                sections:
                  sections.length > 0
                    ? sections
                    : [
                      {
                        heading: page.title,
                        body:
                          lsi(pageData?.desc ?? pageData?.description, primaryLanguage) ||
                          'Stránka učebnice byla stažena z uuBookKit.',
                      },
                    ],
              } satisfies TextbookChapter;
            } catch {
              return null;
            }
          })
        );

        for (const ch of chunkResults) {
          if (ch) chapters.push(ch);
        }
      }

      // Pokud se nepodařilo stáhnout žádnou podstránku kvůli oprávnění, uložíme aspoň osnovu kapitol
      if (chapters.length === 0) {
        pages.slice(0, 30).forEach((p, idx) => {
          chapters.push({
            id: `chap_${awid}_${p.code}`,
            title: p.title,
            order: idx + 1,
            readTimeMinutes: 5,
            summary: p.title,
            sections: [
              {
                heading: p.title,
                body: 'Struktura kapitoly načtena z uuBookKit.',
              },
            ],
          });
        });
      }
    }

    const totalChars = chapters.reduce(
      (acc, c) =>
        acc +
        c.sections.reduce(
          (sAcc, s) => sAcc + s.body.length + (s.codeSnippet?.length ?? 0),
          0
        ),
      0
    );
    const estimatedKb = Math.max(64, Math.round(totalChars / 1024));

    return {
      id: `uubook_${awid}`,
      subjectId: `subj_${awid.slice(0, 8)}`,
      subjectName: bookTitle,
      code: 'UU-BOOK',
      title: bookTitle,
      author,
      version,
      updatedAt: new Date().toISOString(),
      sizeKb: estimatedKb,
      chapters,
    };
  },

  /**
   * Hromadně stáhne a uloží více knih najednou (např. automaticky zkopírované ze schránky z portálu)
   */
  async batchImportBooks(
    awidsOrUrls: string[],
    token?: string,
    studentIdentity = 'default',
    studentSubjects: any[] = [],
    onProgress?: (currentIdx: number, total: number, bookTitle: string) => void
  ): Promise<{ successful: number; failed: number; titles: string[] }> {
    const results = { successful: 0, failed: 0, titles: [] as string[] };
    const total = awidsOrUrls.length;

    for (let i = 0; i < total; i++) {
      const item = awidsOrUrls[i];
      if (!item) continue;
      try {
        if (onProgress) {
          onProgress(i + 1, total, `Kniha ${i + 1} z ${total}...`);
        }
        const book = await this.fetchCompleteBook(item, token, (d, t, title) => {
          if (onProgress) onProgress(i + 1, total, `${title} (${d}/${t})`);
        });

        // Automatické spárování se zapsaným předmětem podle názvu nebo kódu
        const matched = studentSubjects.find(
          (s) =>
            s.name.toLowerCase().includes(book.title.toLowerCase()) ||
            book.title.toLowerCase().includes(s.name.toLowerCase()) ||
            (s.code &&
              (book.title.toLowerCase().includes(s.code.toLowerCase()) ||
                book.code.toLowerCase().includes(s.code.toLowerCase())))
        );
        if (matched) {
          book.subjectId = matched.id;
          book.subjectName = matched.name;
          book.code = matched.code || book.code;
          book.isEnrolled = true;
        }

        const ok = await textbookService.saveImportedBook(book, studentIdentity);
        if (ok) {
          results.successful++;
          results.titles.push(book.title);
        } else {
          results.failed++;
        }
      } catch (e) {
        console.warn(`Chyba při hromadném stažení knihy ${item}:`, e);
        results.failed++;
      }
    }
    return results;
  },

  /**
   * Automaticky synchronizuje a zacachuje reálné učebnice z uuBookKit
   * nalezené ve studijních datech studenta + z katalogu KNOWN_UNICORN_BOOKS.
   */
  async syncAndCacheRealBooks(
    discoveredLinks: DiscoveredBookLink[],
    token: string | undefined,
    studentIdentity: string,
    studentSubjects: any[] = [],
    forceRefresh = false
  ): Promise<{ synced: number; cachedIds: string[] }> {
    const existingCustom = await textbookService.getCustomBooks(studentIdentity);
    const existingIds = new Set(existingCustom.map((b) => b.id));

    // Spojíme automaticky nalezené odkazy ze StudyEngine/Diáře a známé reálné uuBookKit knihy
    const targetsMap = new Map<string, DiscoveredBookLink>();
    for (const link of discoveredLinks) {
      if (link.awid && !targetsMap.has(link.awid)) {
        targetsMap.set(link.awid, link);
      }
    }
    for (const kb of KNOWN_UNICORN_BOOKS) {
      if (!targetsMap.has(kb.awid)) {
        targetsMap.set(kb.awid, {
          awid: kb.awid,
          baseUri: kb.baseUri,
          subjectName: kb.subjectName,
          subjectCode: kb.subjectCode,
          titleHint: kb.title,
        });
      }
    }

    let synced = 0;
    const cachedIds: string[] = [];

    for (const target of targetsMap.values()) {
      const bookId = `uubook_${target.awid}`;
      // Pokud už je reálná kniha s více kapitolami v cache a nechceme forceRefresh, přeskočíme síťový přenos
      const alreadyCachedBook = existingCustom.find((b) => b.id === bookId);
      if (
        !forceRefresh &&
        alreadyCachedBook &&
        alreadyCachedBook.chapters.length > 1 &&
        existingIds.has(bookId)
      ) {
        cachedIds.push(bookId);
        continue;
      }

      try {
        const book = await this.fetchCompleteBook(target.baseUri, token);
        const matchedSubject =
          studentSubjects.find(
            (s) =>
              (target.subjectId && s.id === target.subjectId) ||
              (target.subjectName &&
                s.name.toLowerCase().includes(target.subjectName.toLowerCase())) ||
              s.name.toLowerCase().includes(book.title.toLowerCase()) ||
              book.title.toLowerCase().includes(s.name.toLowerCase())
          ) || undefined;

        if (matchedSubject) {
          book.subjectId = matchedSubject.id;
          book.subjectName = matchedSubject.name;
          book.code = matchedSubject.code || target.subjectCode || 'UU-BOOK';
          book.isEnrolled = true;
        } else if (target.subjectName) {
          book.subjectName = target.subjectName;
          book.code = target.subjectCode || 'UU-BOOK';
        }

        const ok = await textbookService.saveImportedBook(book, studentIdentity);
        if (ok) {
          synced++;
          cachedIds.push(book.id);
        }
      } catch (err) {
        console.warn(`Auto-cache reálné uuBookKit knihy (${target.awid}) selhal:`, err);
      }
    }

    return { synced, cachedIds };
  },
};
