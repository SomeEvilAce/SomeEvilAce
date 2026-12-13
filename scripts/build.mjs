// Builds assets/*.svg and README.md from profile.json + GitHub data.
// Pixel style of acey.acecloud.space: Retro Gaming font (as outlines), blue palette, notched corners.
// Usage: GH_TOKEN=... node scripts/build.mjs      (real data)
//        node scripts/build.mjs --demo             (sample data, no network)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const here = join(root, "scripts");
const cfg = JSON.parse(readFileSync(join(root, "profile.json"), "utf8"));
const icons = JSON.parse(readFileSync(join(here, "icons.json"), "utf8"));
const font = JSON.parse(readFileSync(join(here, "glyphs.json"), "utf8"));
const DEMO = process.argv.includes("--demo");
const TZ = process.env.PROFILE_TIMEZONE || "Europe/Moscow";
const DAY = 86400000;
const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
});
function calendarDay(now = new Date()) {
  const parts = Object.fromEntries(dateFormatter.formatToParts(now).map(p => [p.type, p.value]));
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
}
function updateStamp(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}${TZ === "Europe/Moscow" ? " MSK" : ""}`;
}

// ---------- palette (from style.css of the site) ----------
const C = {
  bg: "#0b1119", text: "#e8eff3", muted: "#acbdcb", accent: "#a9d9f4",
  line: "#8ebcda", lineOpacity: 0.27,
  tile: "#102133", tileRim: "#325672", btn: "#132940", btnRim: "#466f8f", rimLow: "#284f6a",
  logoBg: "#121c27",
};
const LANG = ["#a9d9f4", "#6fb0d6", "#4f90b6", "#3a6f92", "#2b5575", "#1f3f58"];
const LVL = ["#102133", "#18354a", "#25506e", "#3f7fa3", "#7bb6d6"]; // calendar levels

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (n) => Number(n).toLocaleString("en-US");

// ---------- pixel font as outlines ----------
const cpOf = (ch) => (font.glyphs[ch.codePointAt(0)] ? ch.codePointAt(0) : 63);
function layout(str, P) {
  const s = P / font.unit;
  let cum = 0;
  const pos = [];
  for (const ch of [...str]) {
    pos.push(Math.round(cum * s));
    cum += font.glyphs[cpOf(ch)].a;
  }
  return { s, pos, width: Math.round(cum * s), chars: [...str] };
}
const textWidth = (str, P) => layout(str, P).width;
// px offset of the first k characters (for typing animation)
const widthOfFirst = (str, k, P) => { const l = layout(str, P); return k >= l.chars.length ? l.width : l.pos[k]; };

function wrap(str, P, maxW) {
  const lines = [];
  let cur = "";
  for (const word of str.split(" ")) {
    const next = cur ? cur + " " + word : word;
    if (cur && textWidth(next, P) > maxW) { lines.push(cur); cur = word; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

class Doc {
  constructor() { this.used = new Set(); this.extraDefs = ""; }
  text(str, x, y, P, fill, anchor = "start") {
    const l = layout(str, P);
    const x0 = Math.round(anchor === "end" ? x - l.width : anchor === "middle" ? x - l.width / 2 : x);
    let uses = "";
    l.chars.forEach((ch, i) => {
      if (ch === " ") return;
      const cp = cpOf(ch);
      this.used.add(cp);
      uses += `<use href="#g${cp}" x="${(l.pos[i] / l.s).toFixed(1)}"/>`;
    });
    return `<g transform="translate(${x0} ${y}) scale(${l.s.toFixed(5)} ${(-l.s).toFixed(5)})" fill="${fill}">${uses}</g>`;
  }
  svg(W, H, body, label) {
    const defs = [...this.used].map((cp) => `<path id="g${cp}" d="${font.glyphs[cp].d}"/>`).join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" shape-rendering="crispEdges">
<defs>${defs}${this.extraDefs}</defs>
${body}
</svg>
`;
  }
}

// ---------- pixel shapes ----------
function notchD(x, y, w, h, n = 8, st = 4) {
  const p = [[n, 0], [w - n, 0], [w - n, st], [w - st, st], [w - st, n], [w, n], [w, h - n], [w - st, h - n],
    [w - st, h - st], [w - n, h - st], [w - n, h], [n, h], [n, h - st], [st, h - st], [st, h - n], [0, h - n],
    [0, n], [st, n], [st, st], [n, st]];
  return "M" + p.map(([a, b]) => `${x + a} ${y + b}`).join("L") + "Z";
}
function button(x, y, w, h, fill, rim, n = 8, st = 4) {
  return `<path d="${notchD(x, y, w, h, n, st)}" fill="${fill}"/>` +
    `<rect x="${x + n}" y="${y}" width="${w - 2 * n}" height="2" fill="${rim}"/>` +
    `<rect x="${x + n}" y="${y + h - 2}" width="${w - 2 * n}" height="2" fill="${C.rimLow}"/>`;
}
function icon(name, x, y, scale, fill) {
  const ic = icons[name];
  if (!ic) return "";
  return `<path transform="translate(${x} ${y}) scale(${scale})" d="${ic.d}" fill="${fill}"${ic.eo ? ' fill-rule="evenodd"' : ""}/>`;
}
const iconSize = (name, scale) => [icons[name].w * scale, icons[name].h * scale];

// Pixel metaballs from the portfolio's drops.js, baked as SVG keyframes.
// No JavaScript, canvas, external resources or pointer input at display time.
const LIQUID_COLORS = [
  ["#204665", 224], ["#295c7d", 232], ["#3a7597", 238],
  ["#5292ae", 242], ["#76acc3", 247], ["#9ec7d7", 250],
];
const WALL_POOLS = [
  [.94,.10,24,.4,1], [.81,.23,22,1.7,2], [.95,.38,31,2.4,1],
  [.78,.52,23,3.1,2], [.91,.69,32,4.3,1], [.75,.79,15,5.3,2],
  [.95,.97,28,.9,1],
];
function animatedPlasma(x, y, width, height) {
  const cols = Math.ceil(width / 4), rows = Math.ceil(height / 4);
  const frameCount = 184, duration = 23;
  const tracks = LIQUID_COLORS.map(() => []);
  // Merge horizontal runs of equal color vertically to keep the SVG small.
  for (let frame = 0; frame < frameCount; frame++) {
    const angle = 2 * Math.PI * frame / frameCount;
    const pools = WALL_POOLS.map(([px,py,r,phase,orbit]) => {
      const a = angle * orbit + phase;
      return [112 * (px + Math.sin(a)*.11), 184 * (py + Math.cos(a+.65)*.085), r*r];
    });
    const paths = LIQUID_COLORS.map(() => []);
    let active = new Map();
    const finish = ([band, sx, sy, w, h]) => paths[band].push(`M${sx} ${sy}h${w}v${h}h-${w}Z`);
    for (let row = 0; row < rows; row++) {
      const py = (row+.5)*184/rows, next = new Map();
      let prev = -1, start = 0;
      for (let col = 0; col <= cols; col++) {
        let band = -1;
        if (col < cols) {
          const px = (col+.5)*112/cols;
          let field = 1.7*Math.exp((px-112+1)/11);
          for (const [cx,cy,strength] of pools) field += strength/((px-cx)**2+(py-cy)**2+1);
          band = Math.max(-1, Math.min(5, Math.floor((field-1.48)*2)));
        }
        if (band !== prev) {
          if (prev >= 0) {
            const key = `${prev}:${start}:${col-start}`;
            const rect = active.get(key) || [prev,start,row,col-start,0];
            rect[4]++; next.set(key,rect); active.delete(key);
          }
          start=col; prev=band;
        }
      }
      for (const rect of active.values()) finish(rect);
      active=next;
    }
    for (const rect of active.values()) finish(rect);
    paths.forEach((path, i) => tracks[i].push(path.join("") || "M0 0"));
  }
  const body = tracks.map((frames,i) => {
    const [color,alpha] = LIQUID_COLORS[i];
    return `<path d="${frames[0]}" fill="${color}" fill-opacity="${(alpha/255).toFixed(3)}"><animate attributeName="d" calcMode="discrete" dur="${duration}s" repeatCount="indefinite" values="${frames.join(";")}"/></path>`;
  }).join("");
  return `<g transform="translate(${x} ${y}) scale(${width/cols} ${height/rows})" shape-rendering="crispEdges">${body}</g>`;
}

// ---------- data ----------
async function loadData() {
  if (DEMO) return demoData();
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) throw new Error("Set GH_TOKEN (or use --demo)");
  async function graphql(query, variables) {
    for (let attempt = 0; ; attempt++) {
      let res;
      try {
        res = await fetch("https://api.github.com/graphql", {
          method: "POST",
          headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "profile-readme" },
          body: JSON.stringify({ query, variables }),
          signal: AbortSignal.timeout(30000),
        });
      } catch (error) {
        if (attempt >= 2) throw error;
        await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
        continue;
      }
      if (res.status >= 500 && attempt < 2) {
        await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
        continue;
      }
      const json = await res.json();
      if (!res.ok || json.errors || !json.data) {
        throw new Error("GitHub API error (" + res.status + "): " + JSON.stringify(json.errors || json.message || "No data").slice(0, 500));
      }
      return json.data;
    }
  }
  const { user: u } = await graphql(`query($login:String!){
    user(login:$login){
      avatarUrl
      followers{ totalCount }
      all: repositories(ownerAffiliations:OWNER, privacy:PUBLIC){ totalCount }
      contributionsCollection{
        contributionCalendar{ totalContributions weeks{ contributionDays{ date contributionCount } } }
      }
    }
  }`, { login: cfg.username });
  if (!u) throw new Error("GitHub user not found: " + cfg.username);
  const days = Object.create(null);
  for (const w of u.contributionsCollection.contributionCalendar.weeks)
    for (const d of w.contributionDays) days[d.date] = d.contributionCount;
  const langs = Object.create(null);
  let stars = 0;
  const addLanguages = connection => {
    for (const e of connection.edges) langs[e.node.name] = (langs[e.node.name] || 0) + e.size;
  };
  let after = null;
  do {
    const page = await graphql(`query($login:String!, $after:String){
      user(login:$login){
        repositories(first:50, after:$after, ownerAffiliations:OWNER, privacy:PUBLIC, isFork:false, orderBy:{field:NAME, direction:ASC}){
          pageInfo{ hasNextPage endCursor }
          nodes{ id stargazerCount languages(first:30, orderBy:{field:SIZE, direction:DESC}){
            pageInfo{ hasNextPage endCursor } edges{ size node{ name } }
          } }
        }
      }
    }`, { login: cfg.username, after });
    const repos = page.user.repositories;
    for (const r of repos.nodes) {
      stars += r.stargazerCount;
      let languages = r.languages;
      addLanguages(languages);
      while (languages.pageInfo.hasNextPage) {
        const more = await graphql(`query($id:ID!, $after:String){
          node(id:$id){ ... on Repository { languages(first:100, after:$after, orderBy:{field:SIZE, direction:DESC}){
            pageInfo{ hasNextPage endCursor } edges{ size node{ name } }
          } } }
        }`, { id: r.id, after: languages.pageInfo.endCursor });
        languages = more.node.languages;
        addLanguages(languages);
      }
    }
    after = repos.pageInfo.hasNextPage ? repos.pageInfo.endCursor : null;
  } while (after);
  return {
    avatarUrl: u.avatarUrl, stars, days, langs,
    contributions: u.contributionsCollection.contributionCalendar.totalContributions,
    repos: u.all.totalCount, followers: u.followers.totalCount,
  };
}
function demoData() {
  const days = {};
  const today = calendarDay();
  for (let i = 0; i < 30; i++) {
    const d = new Date(today - i * DAY);
    days[d.toISOString().slice(0, 10)] = [0, 3, 1, 0, 7, 12, 2, 0, 5, 0][i % 10];
  }
  return { avatarUrl: null, stars: 12, contributions: 842, repos: 24, followers: 31, days,
    langs: { Lua: 52000, JavaScript: 41000, Python: 18000, HTML: 9000, CSS: 6000, Luau: 3000, Shell: 1000, PowerShell: 1 } };
}
// 48px avatar, shown 3x with pixelated scaling = real pixel art
async function avatarDataUri(url) {
  try {
    if (!url) return null;
    const res = await fetch(url + (url.includes("?") ? "&" : "?") + "s=48");
    if (!res.ok) return null;
    return `data:${res.headers.get("content-type") || "image/png"};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
  } catch { return null; }
}

// ---------- hero ----------
function heroSvg(avatar) {
  const doc = new Doc(), W = 830, H = 208;
  const x = 35, ax = 651, ay = 29, n = 145;
  doc.extraDefs = '<pattern id="grid" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="1" height="1" fill="#303030"/></pattern>';
  let b = '<rect width="830" height="208" fill="#090909"/><rect width="830" height="208" fill="url(#grid)"/>';
  b += '<clipPath id="av"><path d="' + notchD(ax, ay, n, n, 12, 6) + '"/></clipPath>';
  b += '<path d="' + notchD(ax, ay, n, n, 12, 6) + '" fill="#18232c"/>';
  if (avatar) b += '<image href="' + avatar + '" x="'+ax+'" y="'+ay+'" width="'+n+'" height="'+n+'" preserveAspectRatio="xMidYMid slice" style="image-rendering:pixelated" clip-path="url(#av)"/>';
  else b += doc.text(cfg.name[0], ax+n/2, ay+95, 10, C.accent, "middle");
  b += doc.text(cfg.name, x, 84, 4, C.text);
  b += doc.text(".", x + textWidth(cfg.name, 4), 84, 4, C.accent);
  b += doc.text(cfg.intro, x, 121, Math.min(1.7, 2 * (ax-x-20) / textWidth(cfg.intro, 2)), C.muted);
  b += doc.text(cfg.stack, x, 168, Math.min(1.65, 2 * (ax-x-20) / textWidth(cfg.stack, 2)), C.muted);
  return doc.svg(W, H, b, cfg.name + ". " + cfg.intro);
}

// ---------- about rows (like the site's definition list) ----------
function aboutSvg() {
  const doc = new Doc(), W = 830, x = 35, textX = 284;
  doc.extraDefs = '<pattern id="grid" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="1" height="1" fill="#303030"/></pattern>';
  let y = 116, b = "";
  const divider = readFileSync(join(root, "assets", "profile-divider.png")).toString("base64");
  b += '<path d="M35 32h330m100 0h330" stroke="#fff" stroke-width="2"/><path d="M360 28h8v8h-8zm103 0h8v8h-8z" fill="#fff"/>';
  b += '<image x="380" y="0" width="70" height="64" href="data:image/png;base64,' + divider + '" style="image-rendering:pixelated"/>';
  b += doc.text("Where I work", x, 86, 2.8, C.text);
  cfg.about.forEach(({label,text}) => {
    b += doc.text(label, x, y+20, 2.3, C.text);
    const lines = wrap(text, 1.8, W - textX - x);
    lines.forEach((v,i)=>{ b += doc.text(v,textX,y+20+i*25,1.8,C.muted); });
    y += Math.max(1,lines.length)*25+28;
    b += '<path d="M35 '+(y-12)+'h760" stroke="#383838"/>';
  });
  return doc.svg(W, y, '<rect width="'+W+'" height="'+y+'" fill="#090909"/><rect width="'+W+'" height="'+y+'" fill="url(#grid)"/>' + b, "Where I work");
}

// ---------- stats ----------
function statsSvg(d, stamp) {
  const doc = new Doc();
  const W = 830, P = 2;
  let b = "";
  b += doc.text("GitHub activity", 36, 58, 3, C.text);
  const tiles = [[d.stars,"Stars"],[d.contributions,"Contributions"],[d.repos,"Repos"],[d.followers,"Followers"]];
  tiles.forEach(([val,label],i) => {
    const x = 36 + (i % 2)*200, y = 90 + Math.floor(i/2)*93;
    b += doc.text(fmt(val),x,y+39,3,C.accent);
    b += doc.text(label,x,y+68,P,C.muted);
    b += '<path d="M'+x+' '+(y+76)+'h174" stroke="#424242"/>';
  });


  // 21-day calendar
  const CX = 462, CW = 46, CG = 6;
  b += doc.text("Recent activity", CX, 106, P, C.muted);
  "SMTWTFS".split("").forEach((l, i) => { b += doc.text(l, CX + i * (CW + CG) + CW / 2, 138, P, C.muted, "middle"); });
  const today = calendarDay();
  const start = today - (new Date(today).getUTCDay() + 14) * DAY;
  for (let i = 0; i < 21; i++) {
    const ts = start + i * DAY;
    const date = new Date(ts);
    const x = CX + (i % 7) * (CW + CG), y = 148 + Math.floor(i / 7) * 42, h = 36;
    if (ts > today) { b += `<path d="${notchD(x + 1, y + 1, CW - 2, h - 2, 4, 2)}" fill="none" stroke="${C.line}" stroke-opacity="${C.lineOpacity}" stroke-width="2" stroke-dasharray="4 4"/>`; continue; }
    const key = date.toISOString().slice(0, 10);
    const known = Object.hasOwn(d.days, key);
    const n = d.days[key] ?? 0;
    const lvl = n === 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 9 ? 3 : 4;
    b += button(x, y, CW, h, LVL[lvl], lvl ? C.btnRim : C.tileRim, 4, 2);
    if (ts === today) b += `<path d="${notchD(x - 1, y - 1, CW + 2, h + 2, 5, 3)}" fill="none" stroke="${C.accent}" stroke-width="2"/>`;
    b += doc.text(String(date.getUTCDate()), x + CW / 2, y + 26, P, !known ? C.muted : lvl >= 3 ? C.bg : C.text, "middle");
    b += `<g><title>${key}: ${known ? n + " contributions" : "No data from GitHub yet"}</title><rect x="${x}" y="${y}" width="${CW}" height="${h}" fill="transparent"/></g>`;
  }

  // languages
  const total = Object.values(d.langs).reduce((a, c) => a + c, 0) || 1;
  const top = Object.entries(d.langs).filter(([,v])=>v>0).sort((a,c)=>c[1]-a[1]||a[0].localeCompare(c[0],"en"));
  const LY = 330;
  b += doc.text("Languages", 36, LY, P, C.muted);
  const BW = W - 72;
  let bx = 36;
  top.forEach(([, v], i) => {
    const end = i === top.length - 1 ? 36 + BW : Math.min(36+BW,bx+(v/total)*BW);
    const w = end - bx;
    b += `<rect x="${bx}" y="${LY + 16}" width="${w}" height="18" fill="${LANG[i % LANG.length]}"/>`;
    b += `<rect x="${bx}" y="${LY + 16}" width="${w}" height="2" fill="#ffffff" fill-opacity=".18"/>`;
    bx += w;
  });
  let lx = 36, ly = LY + 66;
  top.forEach(([name, v], i) => {
    const label = `${name} ${Math.round((v / total) * 100)}%`;
    const lw = 18 + textWidth(label, P) + 26;
    if (lx + lw > W - 36) { lx = 36; ly += 30; }
    b += `<rect x="${lx}" y="${ly - 12}" width="12" height="12" fill="${LANG[i % LANG.length]}"/>`;
    b += "<g><title>"+esc(label)+"</title>"+doc.text(label, lx + 20, ly + 2, P, C.text)+"</g>";
    lx += lw;
  });
  if (!top.length) b += doc.text("No language data", 36, ly + 2, P, C.muted);
  b += doc.text(`Changed: ${stamp}`, 36, ly + 40, P, C.muted);
  const H = ly + 60;
  doc.extraDefs = '<pattern id="grid" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="1" height="1" fill="#303030"/></pattern>';
  b = `<rect width="${W}" height="${H}" fill="#090909"/><rect width="${W}" height="${H}" fill="url(#grid)"/>` + b;
  return doc.svg(W, H, b, "GitHub activity").replace("<defs>", `<!-- data-changed: ${stamp} -->\n<defs>`);
}

// ---------- link buttons ----------
function linkSvg(l) {
  const doc = new Doc(), w = 151, h = 44, hire = l.id === "hire";
  let b = button(0,0,w,h,hire ? "#18232c" : "#111318",hire ? "#a2c3d6" : "#5b6069",6,2);
  b += doc.text(l.text, w/2, 28, Math.min(1.65, 2*(w-20)/textWidth(l.text,2)), hire ? C.accent : C.text, "middle");
  return doc.svg(w,h,b,l.text);
}

function badgeSvg(bd) {
  const doc = new Doc(), P = 2, h = 40;
  const [iw, ih] = iconSize(bd.icon, 2);
  const w = 12 + iw + 8 + textWidth(bd.text, P) + 12;
  let b = button(0, 0, w, h, C.tile, C.tileRim);
  b += icon(bd.icon, 12, (h - ih) / 2, 2, C.accent);
  b += doc.text(bd.text, 12 + iw + 8, 28, P, C.text);
  return doc.svg(w, h, b, bd.text);
}
const defaultBadgeUrls = {
  pin: "https://www.openstreetmap.org/search?query=Moscow",
  code: "https://www.roblox.com/communities/1100537608",
  briefcase: "https://www.blehbinary.org/",
};
function safeLink(value) {
  try { const url = new URL(value); return url.protocol === "https:" || url.href === "mailto:blehbinary@gmail.com" ? url.href : null; } catch { return null; }
}

// ---------- main ----------
const data = await loadData();
const fallbackAvatar = "data:image/png;base64," + readFileSync(join(root, "assets", "profile-avatar.png")).toString("base64");
const avatar = await avatarDataUri(data.avatarUrl) || fallbackAvatar;
mkdirSync(join(root, "assets"), { recursive: true });
const out = (f, s) => writeFileSync(join(root, "assets", f), s);

out("hero-live-v2.svg", heroSvg(avatar));
out("about.svg", aboutSvg());
// Preserve the timestamp when the rendered data has not changed.
// This avoids a new commit just because the scheduled job ran again.
let previousStats = "";
try { previousStats = readFileSync(join(root, "assets", "stats.svg"), "utf8"); } catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const oldStamp = previousStats.match(/<!-- data-changed: ([0-9A-Za-z :.-]+) -->/)?.[1];
const stamp = updateStamp();
const candidate = statsSvg(data, oldStamp || stamp);
out("stats.svg", candidate === previousStats ? previousStats : statsSvg(data, stamp));
const links = cfg.links.filter((l) => safeLink(l.url));
const badges = cfg.badges.map((b, i) => ({ ...b, id: `badge-${i+1}`, url: safeLink(b.url ?? defaultBadgeUrls[b.icon]) }));
for (const b of badges) out(`${b.id}.svg`, badgeSvg(b));
const badgeMd = badges.map(b => {
  const img = `<img src="assets/${b.id}.svg" height="40" alt="${esc(b.text)}">`;
  return b.url ? `<a href="${esc(b.url)}">${img}</a>` : img;
}).join("\n  ");
for (const l of links) out(`link-${l.id}.svg`, linkSvg(l));

const linkMd = links.map((l) => `<a href="${esc(safeLink(l.url))}"><img src="assets/link-${l.id}.svg" width="18%" alt="${esc(l.text)}"></a>`).join("\n  ");
writeFileSync(join(root, "README.md"), `<div align="center">

<img src="assets/hero-live-v2.svg" width="100%" alt="${esc(cfg.name)}">

</div>

<div align="center">

<img src="assets/about.svg" width="100%" alt="Where I work">

</div>

<p align="center">
  ${linkMd}
</p>

<div align="center">

<a href="https://github.com/${encodeURIComponent(cfg.username)}"><img src="assets/stats.svg" width="100%" alt="GitHub activity"></a>

</div>
`);
console.log("built:", ["hero-live-v2", "about", "stats", ...badges.map(b => b.id), ...links.map((l) => "link-" + l.id)].join(", "));
