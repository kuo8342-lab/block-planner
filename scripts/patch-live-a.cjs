// Adds the newest shared looks to a downloaded copy of the live A page, leaving everything else in it alone.
// (The live page carries a few things the repo's planner-next.html does not, so it is patched rather than replaced.)
// usage: node scripts/patch-live-a.cjs <live.html> <out.html>      Running it again on its own output replaces the old blocks.
const fs = require('fs'), path = require('path'), dir = path.join(__dirname, '../pace-build');
const rd = f => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
const [, , from, to] = process.argv; if (!from || !to) throw new Error('usage: patch-live-a.cjs <live.html> <out.html>');
let s = fs.readFileSync(from, 'utf8'); const before = s.length;
const FILES = ['c-countdown.js', 'c-triage.js', 'c-fields.js', 'c-tidy.js', 'c-focus-card.js', 'c-bits.js', 'c-bits-play.js', 'c-boot-done.js'];
for (const f of [...FILES, 'c-boot.js']) { const a = s.indexOf('<script data-pace="' + f + '">'); if (a >= 0) { const z = s.indexOf('</script>\n', a); s = s.slice(0, a) + s.slice(z + 10); } }
for (const [a, b] of [['family=IBM+Plex+Mono:wght@500;600', 'family=Figtree:wght@400;500;600;700'],
  ['--f-body:Inter,"Noto Sans TC",-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft JhengHei",sans-serif;', '--f-body:Figtree,"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;'],
  ['--f-mono:Inter,"Noto Sans TC",ui-monospace,Consolas,monospace;', '--f-mono:Figtree,"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;']]) {
  if (s.includes(b)) continue; if (s.split(a).length !== 2) throw new Error('font line not found once: ' + a.slice(0, 40)); s = s.replace(a, () => b);
}
if (s.split('</body>').length !== 2) throw new Error('expected one </body>');
if (!s.includes('data-late-font')) { const l = '<link rel="stylesheet" href="https://fonts.googleapis.com'; if (s.split(l).length !== 2) throw new Error('font link not found once'); s = s.replace(l, '<link rel="stylesheet" media="print" data-late-font href="https://fonts.googleapis.com'); }   // c-boot-done.js turns it on
{ const P = '<script data-pace="c-skins.js">window.PACE_KEEP_ORIGINAL_WORDS = true;\n', a = s.indexOf(P), z = s.indexOf('</script>\n', a); if (a < 0) throw new Error('c-skins.js block not found'); s = s.slice(0, a) + P + rd('c-skins.js') + s.slice(z); }   // themes: same file as C
{ const a = "rewards:['等級與成就','Level & rewards'],settings:[", b = "rewards:['等級與成就','Level & rewards'],countdown:['倒數日','Countdowns'],settings:["; if (!s.includes(b)) { if (s.split(a).length !== 2) throw new Error('page list not found once'); s = s.replace(a, () => b); } }   // the countdown page
const license = '/*\n' + rd('react-bits-license.txt').replace(/\*\//g, '* /') + '*/\n';
const block = FILES.map(f => '<script data-pace="' + f + '">' + (f === 'c-bits.js' ? license : '') + rd(f) + '</script>\n').join('');
if (s.split('</head><body>\n').length !== 2) throw new Error('expected one start of body');
const boot = '<script data-pace="c-boot.js">' + rd('c-boot.js') + '</script>\n'; new Function(rd('c-boot.js'));
s = s.replace('</body>', () => block + '</body>').replace('</head><body>\n', () => '</head><body>\n' + boot); fs.writeFileSync(to, s);
for (const m of block.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) new Function(m[1]);
console.log('patched', before, '->', s.length, 'characters');
