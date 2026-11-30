// تحديث فهرس قناة «أثارة من علم» — يعمل تلقائيًا في GitHub Actions
// المصادر: (1) صفحة القناة العامة t.me/s/  (2) بوت تيليجرام عبر getUpdates
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const CHANNEL = process.env.CHANNEL || 'ataarah';
const TOKEN = process.env.BOT_TOKEN || '';
const POSTS_FILE = process.env.POSTS_FILE || 'posts.json';
const STATE_FILE = process.env.STATE_FILE || 'state.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function readJSON(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch { return fallback; }
}

// ───────── أدوات النص ─────────
const norm = s => (s || '')
  .replace(/[ً-ْٰـ]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .toLowerCase();

function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}
const htmlToText = h => decodeEntities(
  (h || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|blockquote)>/gi, '\n').replace(/<[^>]+>/g, '')
).replace(/\n{3,}/g, '\n\n').trim();

function parseSize(txt) {
  const m = /([\d.,]+)\s*(B|KB|MB|GB)/i.exec(txt || '');
  if (!m) return 0;
  const mult = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 }[m[2].toUpperCase()];
  return Math.round(parseFloat(m[1].replace(',', '.')) * mult);
}

// ───────── التصنيف ─────────
const TOPICS = [
  ['أصول الفقه', ['اصول الفقه', 'اصولي', 'الاصول', 'قياس', 'الاجماع', 'مقاصد', 'القواعد الفقهيه', 'قاعده فقهيه', 'دلالات', 'الاستدلال', 'الاجتهاد', 'التخريج الفقهي']],
  ['الفقه', ['فقه', 'الصلاه', 'الزكاه', 'الصيام', 'الحج', 'البيوع', 'النكاح', 'الطلاق', 'المذهب', 'حنبلي', 'الحنابله', 'شافعي', 'مالكي', 'حنفي', 'فتوي', 'فتاوي', 'الاحكام', 'معاملات', 'المواريث', 'الفرائض', 'الطهاره', 'الجنايات', 'مرابحه', 'الربا']],
  ['الحديث وعلومه', ['حديث', 'الاحاديث', 'السنن', 'صحيح البخاري', 'صحيح مسلم', 'البخاري', 'مسند', 'اسناد', 'الاسانيد', 'تخريج', 'الرجال', 'الجرح والتعديل', 'المصطلح', 'السنه النبويه']],
  ['التفسير وعلوم القرآن', ['تفسير', 'القران', 'قراني', 'ايه', 'سوره', 'التجويد', 'القراءات', 'مفسر', 'التنزيل', 'الظلال']],
  ['العقيدة', ['عقيده', 'العقائد', 'توحيد', 'الايمان', 'الاسماء والصفات', 'الفرق', 'السلف', 'اعتقاد']],
  ['اللغة والأدب', ['نحو', 'النحو', 'الصرف', 'بلاغه', 'البلاغه', 'اللغه', 'اعراب', 'الادب', 'شعر', 'قصيده', 'ديوان', 'معجم', 'ابيات', 'العربيه']],
  ['السيرة والتاريخ والتراجم', ['سيره', 'السيره', 'تاريخ', 'تراجم', 'ترجمه', 'غزوه', 'الاعلام', 'الصحابه', 'الخلفاء']],
  ['الفكر والتزكية', ['فكر', 'الفكر', 'تزكيه', 'اخلاق', 'الاخلاق', 'رقائق', 'تاملات', 'تامل', 'تربيه', 'السلوك', 'القلب', 'الزهد', 'النفس']],
];
const RESEARCH = ['بحث', 'رساله', 'ماجستير', 'دكتوراه', 'مجله', 'محكم', 'اطروحه', 'دراسه'];
const AUDIO_EXT = ['mp3', 'm4a', 'ogg', 'oga', 'wav', 'opus', 'aac', 'flac'];
const VIDEO_EXT = ['mp4', 'mkv', 'mov', 'webm'];

function classify(p) {
  const hay = norm([p.title, p.file?.name, p.text].filter(Boolean).join(' '));
  const ext = (p.file?.ext || '').toLowerCase();
  let type;
  if (p.kind === 'audio' || AUDIO_EXT.includes(ext)) type = 'صوتية';
  else if (p.kind === 'video' || VIDEO_EXT.includes(ext)) type = 'مرئي';
  else if (p.file) type = RESEARCH.some(k => hay.includes(k)) ? 'بحث' : 'كتاب';
  else if (/قال الشاعر|ابيات|\*\*\*|قصيده/.test(hay)) type = 'شعر';
  else if ((p.links?.length || p.url) && (p.text || '').length < 400) type = 'رابط';
  else if ((p.text || '').length > 1500) type = 'مقال';
  else type = 'فائدة';
  const topics = TOPICS.filter(([, kws]) => kws.some(k => hay.includes(k))).map(([t]) => t);
  return { type, topics: topics.length ? topics.slice(0, 3) : ['متفرقات'] };
}

function makeTitle(p) {
  if (p.file?.name) {
    return p.file.name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const first = (p.text || '').replace(/https?:\/\/\S+/g, '').split('\n').map(s => s.trim()).find(Boolean) || '';
  const link = (p.url || p.links?.[0] || '').replace(/^https?:\/\/(www\.)?/, '').slice(0, 60);
  return first.length > 90 ? first.slice(0, 88) + '…' : first || link || 'منشور بلا نص';
}

// ───────── (1) صفحة القناة العامة ─────────
function sliceDiv(html, start) {
  // يقتطع وسم div متوازنًا يبدأ عند start
  const re = /<div\b|<\/div>/g; re.lastIndex = start; let depth = 0, m;
  while ((m = re.exec(html))) {
    depth += m[0] === '</div>' ? -1 : 1;
    if (depth === 0) return html.slice(start, m.index + 6);
  }
  return html.slice(start);
}
function inner(block, cls) {
  const i = block.search(new RegExp(`<div[^>]*class="[^"]*\\b${cls}\\b`));
  if (i < 0) return '';
  const d = sliceDiv(block, i);
  return d.replace(/^<div[^>]*>/, '').replace(/<\/div>$/, '');
}

export function parseChannelPage(html) {
  const out = [];
  const re = /<div class="tgme_widget_message [^"]*"[^>]*data-post="([^"\/]+)\/(\d+)"/g; let m;
  while ((m = re.exec(html))) {
    const block = sliceDiv(html, m.index);
    const id = +m[2];
    // تجاهل النص المقتبس من الرد
    const body = block.replace(/<a class="tgme_widget_message_reply[\s\S]*?<\/a>/g, '');
    const textHtml = inner(body, 'tgme_widget_message_text');
    const p = { id, text: htmlToText(textHtml) };
    const links = [...textHtml.matchAll(/<a[^>]*href="(https?:[^"]+)"/g)].map(x => decodeEntities(x[1]));
    if (links.length) p.links = [...new Set(links)].slice(0, 5);
    const prev = /<a class="tgme_widget_message_link_preview"[^>]*href="([^"]+)"/.exec(body);
    if (prev) p.url = decodeEntities(prev[1]);
    const dt = /<time[^>]*datetime="([^"]+)"/.exec(body);
    if (dt) p.date = new Date(dt[1]).toISOString();
    const docTitle = htmlToText(inner(body, 'tgme_widget_message_document_title'));
    const docExtra = htmlToText(inner(body, 'tgme_widget_message_document_extra'));
    if (docTitle) {
      const isAudio = /tgme_widget_message_document_icon[^"]*\baudio\b/.test(body);
      const ext = (/\.([a-z0-9]{2,5})$/i.exec(docTitle) || [])[1] || '';
      if (isAudio && !parseSize(docExtra)) {
        p.kind = 'audio'; p.file = { name: docTitle, ext }; if (docExtra) p.performer = docExtra;
      } else {
        p.file = { name: docTitle, ext, size: parseSize(docExtra) };
        if (isAudio) p.kind = 'audio';
      }
    }
    if (/tgme_widget_message_voice/.test(body)) {
      p.kind = 'audio';
      const du = htmlToText(inner(body, 'tgme_widget_message_voice_duration'));
      if (du) p.duration = du;
    }
    if (/tgme_widget_message_video_player|tgme_widget_message_roundvideo/.test(body)) p.kind = p.kind || 'video';
    if (/tgme_widget_message_photo_wrap/.test(body)) p.hasPhoto = true;
    if (/tgme_widget_message_service|service_message/.test(block) && !p.text && !p.file) continue;
    out.push(p);
  }
  return out;
}

async function fetchPage(before) {
  const url = `https://t.me/s/${CHANNEL}${before ? `?before=${before}` : ''}`;
  for (let tries = 0; tries < 3; tries++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (channel-index)' } });
      if (r.ok) return await r.text();
    } catch {}
    await sleep(2000);
  }
  return '';
}

async function scrape(full) {
  const all = [];
  let before = 0;
  for (let page = 0; page < (full ? 500 : 2); page++) {
    const html = await fetchPage(before);
    const posts = parseChannelPage(html);
    if (!posts.length) break;
    all.push(...posts);
    const minId = Math.min(...posts.map(p => p.id));
    if (minId <= 1 || (before && minId >= before)) break;
    before = minId;
    await sleep(800);
  }
  return all;
}

// ───────── (2) البوت ─────────
function fromBot(msg) {
  const p = { id: msg.message_id, date: new Date(msg.date * 1000).toISOString() };
  p.text = (msg.text || msg.caption || '').trim();
  const ents = [...(msg.entities || []), ...(msg.caption_entities || [])];
  const src = msg.text || msg.caption || '';
  const links = ents.map(e => e.type === 'text_link' ? e.url : e.type === 'url' ? src.substr(e.offset, e.length) : null).filter(Boolean);
  if (links.length) p.links = [...new Set(links)].slice(0, 5);
  const d = msg.document, a = msg.audio;
  if (d) {
    const name = d.file_name || 'ملف';
    p.file = { name, ext: (/\.([a-z0-9]{2,5})$/i.exec(name) || [])[1] || '', size: d.file_size || 0, mime: d.mime_type };
  }
  if (a) {
    p.kind = 'audio';
    const name = a.file_name || [a.performer, a.title].filter(Boolean).join(' - ') || 'مقطع صوتي';
    p.file = { name, ext: (/\.([a-z0-9]{2,5})$/i.exec(name) || [])[1] || 'mp3', size: a.file_size || 0 };
    if (a.duration) p.duration = fmtDur(a.duration);
    if (a.performer) p.performer = a.performer;
  }
  if (msg.voice) { p.kind = 'audio'; p.duration = fmtDur(msg.voice.duration); }
  if (msg.video || msg.video_note) p.kind = 'video';
  if (msg.photo) p.hasPhoto = true;
  return p;
}
const fmtDur = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

async function botUpdates(state) {
  if (!TOKEN) { console.log('لا يوجد BOT_TOKEN — تخطي البوت'); return []; }
  const out = [];
  for (let i = 0; i < 50; i++) {
    const q = new URLSearchParams({ offset: String(state.offset || 0), timeout: '0', limit: '100',
      allowed_updates: JSON.stringify(['channel_post', 'edited_channel_post']) });
    let j;
    try { j = await (await fetch(`https://api.telegram.org/bot${TOKEN}/getUpdates?${q}`)).json(); }
    catch (e) { console.log('تعذر الاتصال بالبوت', e.message); break; }
    if (!j.ok) { console.log('خطأ من البوت:', j.description); break; }
    if (!j.result.length) break;
    for (const u of j.result) {
      state.offset = u.update_id + 1;
      const msg = u.channel_post || u.edited_channel_post;
      if (!msg) continue;
      const un = (msg.chat?.username || '').toLowerCase();
      if (un && un !== CHANNEL.toLowerCase()) continue;
      if (!state.channelTitle && msg.chat?.title) state.channelTitle = msg.chat.title;
      out.push(fromBot(msg));
    }
  }
  return out;
}

// ───────── الدمج ─────────
function merge(base, extra) {
  const r = { ...base };
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    if (k === 'file' && r.file) r.file = { ...r.file, ...Object.fromEntries(Object.entries(v).filter(([, x]) => x)) };
    else r[k] = v;
  }
  return r;
}

export async function main() {
  const state = await readJSON(STATE_FILE, {});
  const old = await readJSON(POSTS_FILE, { posts: [] });
  const map = new Map(old.posts.map(p => [p.id, p]));

  const scraped = await scrape(!state.fullScrapeDone);
  if (scraped.length) state.fullScrapeDone = true;
  for (const p of scraped) map.set(p.id, merge(map.get(p.id) || {}, p));

  const fromB = await botUpdates(state);
  for (const p of fromB) map.set(p.id, merge(map.get(p.id) || {}, p));

  const posts = [...map.values()]
    .filter(p => p.text || p.file || p.kind)
    .map(p => {
      const t = { ...p };
      t.title = makeTitle(t);
      Object.assign(t, classify(t));
      if (t.text && t.text.length > 700) t.text = t.text.slice(0, 700) + '…';
      return t;
    })
    .sort((a, b) => b.id - a.id);

  const changed = JSON.stringify(posts) !== JSON.stringify(old.posts);
  const today = new Date().toISOString().slice(0, 10);
  if (changed || state.lastRun !== today) {
    state.lastRun = today; // يُبقي المستودع نشطًا حتى لا يوقف GitHub المهمة المجدولة
  }
  if (changed) {
    await writeFile(POSTS_FILE, JSON.stringify({
      channel: CHANNEL, title: state.channelTitle || 'أثارة من علم',
      updated: new Date().toISOString(), count: posts.length, posts }, null, 1));
  }
  await writeFile(STATE_FILE, JSON.stringify(state, null, 1));
  console.log(`تم: ${posts.length} منشورًا (صفحة القناة: ${scraped.length}، البوت: ${fromB.length})${changed ? '' : ' — لا تغيير'}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
