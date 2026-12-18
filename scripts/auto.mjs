// Quy trình dự phòng: tự viết bài bằng Gemini (gói miễn phí) khi chưa có bài của ngày hôm nay.
// Chạy: node scripts/auto.mjs [--section d|a|m|l] [--force] [--date YYYY-MM-DD] [--mock tệp.json]
// Biến môi trường: GEMINI_API_KEY (bắt buộc), LS_KEY (cho chuyên mục riêng), GEMINI_MODEL (tùy chọn).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf('--' + k); return i < 0 ? null : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const MODELS = [process.env.GEMINI_MODEL, 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3-flash-preview'].filter(Boolean);
let MODEL = MODELS[0];
const KEY = process.env.GEMINI_API_KEY || '';
const LS_KEY = process.env.LS_KEY || '';
const MOCK = opt('mock');
const FORCE = !!opt('force');
const log = (...a) => console.log(...a);
const summary = [];

// ---------- ngày giờ Việt Nam ----------
const vn = new Date(Date.now() + 7 * 3600e3);
const DATE = typeof opt('date') === 'string' ? opt('date') : vn.toISOString().slice(0, 10);
const WD = new Date(DATE + 'T00:00:00Z').getUTCDay(); // 0 = Chủ nhật
const DDMM = DATE.slice(8, 10) + '/' + DATE.slice(5, 7) + '/' + DATE.slice(0, 4);

const SECTIONS = {
  d: { name: 'Văn Bản Pháp Lý', dir: 'data', due: () => true, sample: 'data/2026-12-15.json' },
  a: { name: 'Án lệ tuần', dir: 'data/anle', due: () => WD === 5 },
  m: { name: 'Thương vụ M&A', dir: 'data/ma', due: () => WD === 3 },
  l: { name: 'LS Group và E1', dir: 'data/ls', due: () => WD === 1, enc: true },
};

// ---------- mã hóa chuyên mục riêng (AES-256-GCM, giống tools/lscrypt.mjs) ----------
const lsKey = () => { const k = Buffer.from(LS_KEY.replace(/-/g, '+').replace(/_/g, '/'), 'base64'); if (k.length !== 32) throw new Error('Thiếu hoặc sai LS_KEY'); return k; };
function dec(b64) { const u = Buffer.from(b64.trim(), 'base64'); const d = crypto.createDecipheriv('aes-256-gcm', lsKey(), u.subarray(0, 12)); d.setAuthTag(u.subarray(u.length - 16)); return Buffer.concat([d.update(u.subarray(12, u.length - 16)), d.final()]).toString('utf8'); }
function enc(txt) { const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', lsKey(), iv); return Buffer.concat([iv, c.update(txt, 'utf8'), c.final(), c.getAuthTag()]).toString('base64'); }

const file = (s, name) => path.join(ROOT, SECTIONS[s].dir, name + (SECTIONS[s].enc ? '.enc' : '.json'));
const readData = (s, name) => { const f = file(s, name); if (!fs.existsSync(f)) return null; const t = fs.readFileSync(f, 'utf8'); return JSON.parse(SECTIONS[s].enc ? dec(t) : t); };
const writeData = (s, name, obj) => { const t = JSON.stringify(obj, null, 1); fs.writeFileSync(file(s, name), SECTIONS[s].enc ? enc(t) : t + '\n'); };
const readPrompt = (n) => { const p = path.join(ROOT, 'prompts', n); return fs.existsSync(p + '.enc') ? dec(fs.readFileSync(p + '.enc', 'utf8')) : fs.readFileSync(p, 'utf8'); };

const GEN_SHAPE = `CẤU TRÚC CHUNG (dùng đúng khóa):
{"date","kicker","big","title","headline","summary","summary_src":[{"t","u"}],"meta":[["Nhãn","Giá trị"]],"meta_src":[{"t","u"}],"timeline":[{"d":"DD/MM/YYYY","l","src":[{"t","u"}],"hot":true|false}],
 "sections":[ {"id":"chu-khong-dau","h":"Tiêu đề mục","type":...}: "text" -> "p":[{"text","src":[{"t","u"}]}]; "compare" -> "l1","l2","rows":[{"topic","tag":"Khen|Lưu ý|Chê","left","right","note","src":[{"t","u"}]}]; "points" -> "items":[{"tag":"Khen|Lưu ý|Chê","who","text","src":{"t","u"}}]; "table" -> "cols":["Cột 1",...,"Nguồn"],"rows":[{"c":["ô 1",...(không gồm cột Nguồn)],"src":[{"t","u"}]}]; "list" -> "items":[{"text","src":[{"t","u"}]}]; "todo" -> "items":["..."] ],
 "sources":[{"t","o":"cơ quan/loại nguồn","u"}],"note":"ghi chú về nguồn, phần chưa kiểm chứng"}`;

function trimSample(s, obj) {
  if (!obj) return null;
  const o = JSON.parse(JSON.stringify(obj));
  if (s === 'd' && Array.isArray(o.changes)) o.changes = o.changes.slice(0, 2);
  if (Array.isArray(o.sections)) o.sections = o.sections.map((x) => ({ ...x, ...(x.items ? { items: x.items.slice(0, 2) } : {}), ...(x.rows ? { rows: x.rows.slice(0, 2) } : {}), ...(x.p ? { p: x.p.slice(0, 2) } : {}) }));
  if (Array.isArray(o.sources)) o.sources = o.sources.slice(0, 3);
  return o;
}

async function buildPrompt(s) {
  const idx = readData(s, 'index') || [];
  const parts = [readPrompt('common.md'), readPrompt(s === 'l' ? 'ls.md' : s + '.md')];
  parts.push(`HÔM NAY: ${DDMM} (giờ Việt Nam).`);
  parts.push('DANH SÁCH ĐÃ VIẾT (không chọn lại):\n' + JSON.stringify(idx.map((e) => ({ date: e.date, title: e.title || e.law, latest: e.latest }))));
  if (s === 'd') parts.push('BÀI MẪU (chỉ để biết cấu trúc, rút gọn còn 2 thay đổi):\n' + JSON.stringify(trimSample(s, readData(s, '2026-12-15'))));
  else {
    parts.push(GEN_SHAPE);
    const latest = idx.slice().sort((a, b) => b.date.localeCompare(a.date))[0];
    const sample = latest ? readData(s, latest.date) : null;
    if (s === 'l') {
      parts.push('BẢNG MỐC HIỆN TẠI:\n' + JSON.stringify(readData(s, 'moc')));
      if (sample) parts.push('BẢN TIN GẦN NHẤT:\n' + JSON.stringify(sample));
    } else if (sample) parts.push('BÀI MẪU (chỉ để biết cấu trúc và văn phong, đã rút gọn):\n' + JSON.stringify(trimSample(s, sample)));
  }
  const found = await gather(parts[1]);
  parts.push('KẾT QUẢ TÌM KIẾM (do hệ thống tìm sẵn; chỉ dùng các link này hoặc link xuất hiện trong chính các trang bạn đọc):\n' + found.map((e, i) => `${i + 1}. ${e.t} | ${e.s || ''} | ${e.d || ''} | ${e.u}${e.x ? ' | ' + e.x : ''}`).join('\n'));
  if (!found.length) throw new Error('Không tìm được tin nào, không viết bài.');
  const docs = await readPages(found);
  if (docs.length) parts.push('TÀI LIỆU ĐÃ ĐỌC SẴN (nội dung trang, dùng làm căn cứ chính; link của tài liệu được phép dẫn):\n' + docs.map((d, i) => `=== [${i + 1}] ${d.t} | ${d.u}\n${d.x}`).join('\n\n'));
  return parts.join('\n\n').replaceAll('{DATE}', DATE).split('\n').filter((l) => !l.startsWith('TRUY VẤN:')).join('\n');
}

// ---------- gọi Gemini ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function gemini(prompt) {
  if (MOCK) return fs.readFileSync(MOCK, 'utf8');
  const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }], tools: [{ url_context: {} }], generationConfig: { temperature: 0.3, maxOutputTokens: 65536 } };
  let busy = 0;
  for (let i = 0; i < 16; i++) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
    log(`Gọi ${MODEL}…`);
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY }, body: JSON.stringify(body) });
    if (r.status === 404 || (r.status === 400 && i === 0)) {
      const e = await r.text(); const k = MODELS.indexOf(MODEL);
      if (k >= 0 && k < MODELS.length - 1) { log(`${MODEL} không dùng được (${r.status}), chuyển mẫu khác.`, e.slice(0, 200)); MODEL = MODELS[k + 1]; continue; }
      throw new Error(`Gemini lỗi ${r.status}: ` + e.slice(0, 600));
    }
    if (r.status === 429 || r.status >= 500) {
      busy = (busy || 0) + 1;
      const k = MODELS.indexOf(MODEL);
      if (busy >= 4 && k < MODELS.length - 1) { log(`${MODEL} đang quá tải (${r.status}), chuyển sang mẫu khác.`); MODEL = MODELS[k + 1]; busy = 0; continue; }
      log(`Gemini trả ${r.status}, đợi rồi thử lại…`); await sleep(60000); continue;
    }
    const j = await r.json();
    if (!r.ok) throw new Error(`Gemini lỗi ${r.status}: ` + JSON.stringify(j.error || j).slice(0, 800));
    const txt = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
    const read = (j.candidates?.[0]?.url_context_metadata?.url_metadata || j.candidates?.[0]?.urlContextMetadata?.urlMetadata || []).length;
    busy = 0;
    if (txt.trim()) { log(`Gemini (${MODEL}) đã đọc ${read} trang.`); return txt; }
    log('Gemini trả về rỗng, thử lại…', JSON.stringify(j).slice(0, 300));
  }
  throw new Error('Gemini không trả lời sau nhiều lần thử');
}

// ---------- tìm tin (miễn phí, qua RSS của Bing) ----------
const unesc = (t) => t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]+>/g, '').trim();
function realLink(l) { try { const u = new URL(l); const p = u.searchParams.get('url'); return p ? decodeURIComponent(p) : l; } catch { return l; } }
async function search(q) {
  const web = q.startsWith('web:'); const query = web ? q.slice(4).trim() : q;
  const vi = /[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/i.test(query);
  const url = web ? `https://www.bing.com/search?format=rss&count=20&q=${encodeURIComponent(query)}` : `https://www.bing.com/news/search?format=rss&count=20&q=${encodeURIComponent(query)}${vi ? '&setlang=vi&cc=VN' : '&setlang=en'}`;
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) });
    const x = await r.text();
    return [...x.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
      const g = (t) => { const k = m[1].match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return k ? unesc(k[1]) : ''; };
      return { t: g('title'), u: realLink(g('link')), d: g('pubDate'), s: g('News:Source'), x: g('description').slice(0, 220) };
    }).filter((e) => /^https?:/.test(e.u));
  } catch (e) { log('Không tìm được:', q, e.message); return []; }
}
async function gather(prompt) {
  const line = prompt.split('\n').find((l) => l.startsWith('TRUY VẤN:'));
  const qs = line ? line.slice(9).split('|').map((x) => x.trim()).filter(Boolean) : [];
  const seen = new Set(); const out = [];
  for (const q of qs) { for (const e of await search(q)) { if (!seen.has(e.u)) { seen.add(e.u); out.push(e); } } await sleep(800); }
  log(`Tìm được ${out.length} kết quả từ ${qs.length} truy vấn.`);
  return out.slice(0, 80);
}
const GOOD = /(\.gov\.vn|toaan|quochoi|chinhphu|vbpl|daibieunhandan|tapchitoaan|kiemsat|vnexpress|tuoitre|thanhnien|vneconomy|baodautu|plo\.vn|vietnamnet|luatvietnam|thuvienphapluat|reuters|bloomberg|ft\.com|wsj|cnbc|nytimes|apnews|nikkei|sec\.gov|europa\.eu|gov\.uk|ftc\.gov|justice\.gov|yonhap|koreaherald|joongang|todayenergy|vietnamnews|theinvestor)/i;
function htmlText(h) {
  h = h.replace(/<(script|style|noscript|svg|header|footer|nav|aside|form)[\s\S]*?<\/\1>/gi, ' ');
  const art = h.match(/<article[\s\S]*?<\/article>/i); if (art && art[0].length > 1500) h = art[0];
  return unesc(h.replace(/<br\s*\/?>|<\/p>|<\/h\d>|<\/li>|<\/tr>/gi, '\n')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}
async function readPages(found, max = 10) {
  const pick = [...found.filter((e) => GOOD.test(e.u)), ...found.filter((e) => !GOOD.test(e.u))];
  const docs = [];
  for (const e of pick) {
    if (docs.length >= max) break;
    try {
      const r = await fetch(e.u, { headers: { 'user-agent': UA, accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
      if (!r.ok || !/html|text/.test(r.headers.get('content-type') || '')) continue;
      const t = htmlText(await r.text());
      if (t.length < 800) continue;
      docs.push({ u: r.url || e.u, t: e.t, x: t.slice(0, 6000) });
    } catch { /* bỏ qua trang không mở được */ }
  }
  log(`Đã tự đọc ${docs.length} trang.`);
  return docs;
}

function extractJSON(txt) {
  const m = txt.match(/```json\s*([\s\S]*?)```/) || txt.match(/```\s*([\s\S]*?)```/);
  return m ? m[1] : txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1);
}
function parseJSON(txt) {
  const t = extractJSON(txt);
  try { return JSON.parse(t); } catch (e) {
    const t2 = t.replace(/,\s*([}\]])/g, '$1').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ');
    return JSON.parse(t2);
  }
}
async function repairJSON(txt) {
  if (MOCK) throw new Error('JSON hỏng');
  log('Nhờ Gemini sửa JSON…');
  const body = { contents: [{ role: 'user', parts: [{ text: 'Đoạn sau là JSON bị lỗi cú pháp. Trả về đúng JSON đó đã sửa cho hợp lệ, giữ nguyên toàn bộ nội dung, không thêm bớt chữ nào khác:\n\n' + extractJSON(txt) }] }], generationConfig: { temperature: 0, maxOutputTokens: 65536, responseMimeType: 'application/json' } };
  for (const m of MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY }, body: JSON.stringify(body) });
      if (!r.ok) continue;
      const j = await r.json();
      return JSON.parse((j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join(''));
    } catch { /* thử mẫu khác */ }
  }
  throw new Error('Không sửa được JSON');
}

// ---------- kiểm tra link ----------
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
async function resolve(u) {
  if (!/vertexaisearch\.cloud\.google\.com|grounding-api-redirect/.test(u)) return u;
  try { const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(15000) }); return r.headers.get('location') || u; } catch { return u; }
}
async function alive(u) {
  if (!/^https?:\/\//.test(u)) return false;
  if (process.env.LINKCHECK_OFFLINE) return !/\.invalid\//.test(u); // chỉ dùng khi chạy thử
  for (const method of ['HEAD', 'GET']) {
    try {
      const r = await fetch(u, { method, redirect: 'follow', headers: { 'user-agent': UA, accept: 'text/html,*/*' }, signal: AbortSignal.timeout(20000) });
      if (r.status === 404 || r.status === 410) return false;
      if (r.status < 400 || [401, 403, 429, 451].includes(r.status) || r.status >= 500) return true;
    } catch (e) {
      const code = e.cause?.code || e.code || '';
      if (/ENOTFOUND|EAI_AGAIN|ERR_INVALID_URL|ERR_TLS_CERT_ALTNAME/.test(code)) return false;
      if (e.name === 'TimeoutError' || e.name === 'AbortError') return true; // trang chậm hoặc chặn nước ngoài: giữ lại
    }
  }
  return true;
}
function collectUrls(node, out = new Set()) {
  if (Array.isArray(node)) node.forEach((x) => collectUrls(x, out));
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) { if (k === 'u' && typeof v === 'string') out.add(v); else collectUrls(v, out); }
  return out;
}
function mapUrls(node, map) {
  if (Array.isArray(node)) return node.map((x) => mapUrls(x, map));
  if (node && typeof node === 'object') { const o = {}; for (const [k, v] of Object.entries(node)) o[k] = k === 'u' && typeof v === 'string' ? (map.get(v) || v) : mapUrls(v, map); return o; }
  return node;
}
// Xóa link hỏng; ý nào trong danh sách mất hết nguồn thì xóa luôn ý đó.
function clean(node, dead, inArray = false) {
  if (Array.isArray(node)) return node.map((x) => clean(x, dead, true)).filter((x) => x !== null);
  if (!node || typeof node !== 'object') return node;
  if (typeof node.u === 'string' && dead.has(node.u)) return null;
  const o = {};
  for (const [k, v] of Object.entries(node)) o[k] = clean(v, dead, false);
  if (inArray && 'src' in node) {
    const had = Array.isArray(node.src) ? node.src.length > 0 : !!node.src;
    const now = Array.isArray(o.src) ? o.src.length > 0 : !!o.src;
    if (had && !now) return null;
  }
  for (const k of ['src', 'summary_src', 'meta_src', 'sources']) if (k in o && o[k] === null) o[k] = [];
  return o;
}

// ---------- một chuyên mục ----------
async function runSection(s) {
  const S = SECTIONS[s];
  if (fs.existsSync(file(s, DATE)) && !FORCE) { log(`[${S.name}] Đã có bài ngày ${DDMM}, bỏ qua.`); summary.push(`- ${S.name}: đã có bài, bỏ qua`); return; }
  if (S.enc && !LS_KEY) { log(`[${S.name}] Thiếu LS_KEY, bỏ qua.`); summary.push(`- ${S.name}: thiếu LS_KEY, bỏ qua`); return; }
  log(`[${S.name}] Đang viết bài ngày ${DDMM} bằng ${MODEL}…`);
  const prompt = await buildPrompt(s);
  let out = null, lastErr;
  for (let i = 0; i < 2 && !out; i++) {
    let raw = '';
    try { raw = await gemini(prompt); out = parseJSON(raw); } catch (e) {
      lastErr = e; log('Không đọc được kết quả:', e.message);
      if (/không trả lời|Gemini lỗi/.test(e.message)) break;
      if (raw) { try { out = await repairJSON(raw); } catch (e2) { log(e2.message); } }
    }
  }
  if (!out) throw lastErr;
  let { entry, index_item, moc } = out;
  if (!entry || !index_item) throw new Error('Kết quả thiếu entry hoặc index_item');
  entry.date = DATE; index_item.date = DATE;

  const urls = [...collectUrls(entry)];
  const map = new Map();
  for (const u of urls) map.set(u, await resolve(u));
  entry = mapUrls(entry, map);
  const dead = new Set();
  const finals = [...new Set(map.values())];
  for (let i = 0; i < finals.length; i += 8) {
    const batch = finals.slice(i, i + 8);
    const res = await Promise.all(batch.map(alive));
    batch.forEach((u, k) => { if (!res[k]) dead.add(u); });
  }
  log(`[${S.name}] Kiểm tra ${finals.length} link: ${dead.size} link hỏng bị loại.`);
  entry = clean(entry, dead);
  if (dead.size) entry.note = [entry.note, `Bài do quy trình dự phòng tự động viết; đã loại ${dead.size} nguồn không mở được.`].filter(Boolean).join(' ');
  else entry.note = [entry.note, 'Bài do quy trình dự phòng tự động viết.'].filter(Boolean).join(' ');

  // Ngưỡng chất lượng tối thiểu
  if (s === 'd') { if (!Array.isArray(entry.changes) || entry.changes.length < 4) throw new Error('Còn quá ít thay đổi có nguồn hợp lệ, không đăng.'); entry.changes.forEach((c, i) => { c.id = 'c' + (i + 1); }); }
  else {
    entry.sections = (entry.sections || []).filter((x) => (x.p || x.items || x.rows || []).length > 0);
    const n = entry.sections.reduce((a, x) => a + (x.p || x.items || x.rows || []).length, 0);
    if (n < (s === 'l' ? 1 : 8)) throw new Error(`Bài quá sơ sài (${n} ý có nguồn), không đăng.`);
    const pts = entry.sections.filter((x) => x.type === 'points').reduce((a, x) => a + x.items.length, 0);
    if (s !== 'l' && pts < 3) throw new Error(`Quá ít bình luận chuyên gia có nguồn (${pts}), không đăng.`);
  }

  writeData(s, DATE, entry);
  const idx = (readData(s, 'index') || []).filter((e) => e.date !== DATE);
  writeData(s, 'index', [index_item, ...idx]);
  if (s === 'l' && moc && typeof moc === 'object') { moc.date = DATE; writeData(s, 'moc', moc); }
  log(`[${S.name}] Đã lưu bài ngày ${DDMM}.`);
  summary.push(`- ${S.name}: đã viết bài mới (${finals.length} nguồn, loại ${dead.size} link hỏng)`);
}

// ---------- chạy ----------
const want = typeof opt('section') === 'string' && opt('section') !== 'auto' ? [opt('section')] : Object.keys(SECTIONS).filter((s) => SECTIONS[s].due());
if (!KEY && !MOCK) { log('Chưa có GEMINI_API_KEY, không làm gì.'); process.exit(0); }
let failed = 0;
for (const s of want) {
  try { await runSection(s); } catch (e) { failed++; log(`[${SECTIONS[s].name}] LỖI: ${e.message}`); summary.push(`- ${SECTIONS[s].name}: lỗi – ${e.message}`); }
}
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Bản tin dự phòng ${DDMM}\n${summary.join('\n') || '- Hôm nay không có chuyên mục nào đến lịch'}\n`);
process.exit(failed && failed === want.length ? 1 : 0);
