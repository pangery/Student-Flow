const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function loadBookKitService(fetchMock) {
  const output = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, '../src/services/bookKitService.ts'), 'utf8'),
    {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }
  ).outputText;

  const savedBooks = [];
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', 'fetch', output);
  fn(
    (name) => {
      if (name === './textbookService') {
        return {
          textbookService: {
            getCustomBooks: async () => [...savedBooks],
            saveImportedBook: async (book) => {
              const idx = savedBooks.findIndex((b) => b.id === book.id);
              if (idx >= 0) savedBooks[idx] = book;
              else savedBooks.push(book);
              return true;
            },
          },
        };
      }
      throw new Error(`Unexpected dependency ${name}`);
    },
    mod,
    mod.exports,
    fetchMock || (async () => ({ ok: false, status: 500 }))
  );

  return { ...mod.exports, savedBooks };
}

test('parseBookUrl extracts baseUri and awid correctly from standard uuBookKit URLs, uuos9 URLs, and bare AWID', () => {
  const { parseBookUrl } = loadBookKitService();
  const rawAwid = '8962d5830fac414698f0d1ade5b2ca2c';
  const res1 = parseBookUrl(rawAwid);
  assert.ok(res1);
  assert.equal(res1.awid, rawAwid);
  assert.equal(res1.baseUri, `https://uuapp.plus4u.net/uu-bookkit-maing01/${rawAwid}/`);

  const fullUrl = 'https://uuapp.plus4u.net/uu-bookkit-maing01/8962d5830fac414698f0d1ade5b2ca2c/book/page?code=59871216';
  const res2 = parseBookUrl(fullUrl);
  assert.ok(res2);
  assert.equal(res2.awid, rawAwid);
  assert.equal(res2.pageCode, '59871216');

  const uuos9Url = 'https://uuos9.plus4u.net/uu-bookkitg01-main/78462435-8962d5830fac414698f0d1ade5b2ca2c/book';
  const res3 = parseBookUrl(uuos9Url);
  assert.ok(res3);
  assert.equal(res3.awid, rawAwid);

  assert.equal(parseBookUrl('invalid-url-string'), null);
});

test('toPageList creates correctly chained and ordered table of contents', () => {
  const { toPageList } = loadBookKitService();
  const structure = {
    itemMap: {
      p2: { label: { cs: 'Kapitola 2' }, previous: 'p1', next: 'p3', indent: 0 },
      p1: { label: { cs: 'Úvod' }, next: 'p2', indent: 0 },
      p3: { label: { cs: 'Závěr' }, previous: 'p2', indent: 0 },
    },
  };
  const list = toPageList(structure, 'cs');
  assert.equal(list.length, 3);
  assert.equal(list[0].code, 'p1');
  assert.equal(list[0].title, 'Úvod');
  assert.equal(list[1].code, 'p2');
  assert.equal(list[1].title, 'Kapitola 2');
  assert.equal(list[2].code, 'p3');
  assert.equal(list[2].title, 'Závěr');
});

test('parseUu5Sections strips XML tags and produces clean chapter sections, code blocks, and array body parts', () => {
  const { parseUu5Sections } = loadBookKitService();
  const sample = `<uu5string/><UU5.Bricks.Section header="Architektura mikroslužeb"><UU5.Bricks.P>Základní principy komunikace mezi službami.</UU5.Bricks.P><UU5.Bricks.Code>const app = express();</UU5.Bricks.Code></UU5.Bricks.Section>`;
  const sections = parseUu5Sections(sample);
  assert.equal(sections.length, 1);
  assert.equal(sections[0].heading, 'Architektura mikroslužeb');
  assert.equal(sections[0].body, 'Základní principy komunikace mezi službami.');
  assert.equal(sections[0].codeSnippet, 'const app = express();');

  // Test array of uuBookKit body parts
  const arrayBody = [
    { header: { cs: 'REST rozhraní' }, content: '<uu5string/><UU5.Bricks.Section header="REST rozhraní"><UU5.Bricks.P>HTTP metody GET a POST v uuApp.</UU5.Bricks.P></UU5.Bricks.Section>' },
  ];
  const arraySections = parseUu5Sections(arrayBody);
  assert.equal(arraySections.length, 1);
  assert.equal(arraySections[0].heading, 'REST rozhraní');
});

test('extractAllBookUrls and discoverBookLinksInEntities detect uuBookKit URLs from arbitrary page text and StudyEngine entities', () => {
  const { extractAllBookUrls, discoverBookLinksInEntities } = loadBookKitService();

  const rawText = `
  Seznam materiálů:
  1. Databáze: https://uuapp.plus4u.net/uu-bookkit-maing01/11112222333344445555666677778888/book
  2. Architektury: https://uuapp.plus4u.net/uu-bookkit-maing01/aaaabbbbccccddddeeeeffff00001111/
  3. AWID pouze: 99998888777766665555444433332222
  `;

  const extracted = extractAllBookUrls(rawText);
  assert.equal(extracted.length, 3);
  assert.equal(extracted[0].awid, '11112222333344445555666677778888');
  assert.equal(extracted[1].awid, 'aaaabbbbccccddddeeeeffff00001111');
  assert.equal(extracted[2].awid, '99998888777766665555444433332222');

  const entities = [
    {
      oid: 'group-1',
      name: 'Vývoj mobilních aplikací',
      desc: 'Studijní opora: https://uuapp.plus4u.net/uu-bookkit-maing01/11112222333344445555666677778888/book',
    },
  ];
  const discovered = discoverBookLinksInEntities(entities);
  assert.equal(discovered.length, 1);
  assert.equal(discovered[0].awid, '11112222333344445555666677778888');
  assert.equal(discovered[0].subjectName, 'Vývoj mobilních aplikací');
});

test('fetchCompleteBook and syncAndCacheRealBooks download and cache real uuBookKit chapters with POST fallback', async () => {
  const awid = '8962d5830fac414698f0d1ade5b2ca2c';
  const fetchMock = async (url, opts) => {
    // Simulate server requiring POST for getBookStructure
    if (url.includes('getBookStructure') && opts?.method === 'GET') {
      return { ok: false, status: 405 };
    }
    if (url.includes('getBookStructure') && opts?.method === 'POST') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          itemMap: {
            page1: { label: { cs: '1. Úvod do Backend Systems' }, next: 'page2', indent: 0 },
            page2: { label: { cs: '2. Datová vrstva a uuApp' }, previous: 'page1', indent: 0 },
          },
        }),
      };
    }
    if (url.includes('loadBook')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          name: { cs: 'Backend Systems Development' },
          languages: ['cs'],
          sys: { rev: 5 },
        }),
      };
    }
    if (url.includes('loadPage')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          body: [
            {
              content:
                '<uu5string/><UU5.Bricks.Section header="Architektura uuApp"><UU5.Bricks.P>Detailní popis serverové části aplikace v Unicorn ekosystému.</UU5.Bricks.P></UU5.Bricks.Section>',
            },
          ],
        }),
      };
    }
    return { ok: false, status: 404 };
  };

  const { bookKitService, savedBooks } = loadBookKitService(fetchMock);
  const res = await bookKitService.syncAndCacheRealBooks(
    [{ awid, baseUri: `https://uuapp.plus4u.net/uu-bookkit-maing01/${awid}/`, subjectName: 'Backend Systems' }],
    'real-oidc-token',
    'student-1',
    [{ id: 'sub-bsd', name: 'Backend Systems', code: 'UU.BSD' }]
  );

  assert.equal(res.synced, 1);
  assert.equal(savedBooks.length, 1);
  assert.equal(savedBooks[0].id, `uubook_${awid}`);
  assert.equal(savedBooks[0].title, 'Backend Systems Development');
  assert.equal(savedBooks[0].chapters.length, 2);
  assert.equal(savedBooks[0].chapters[0].title, '1. Úvod do Backend Systems');
  assert.equal(savedBooks[0].chapters[0].sections[0].heading, 'Architektura uuApp');
});

