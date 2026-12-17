import * as cheerio from 'cheerio';
const allowed = new Set(['p','div','span','h1','h2','h3','h4','ul','ol','li','pre','code','strong','b','em','i','br','hr','table','thead','tbody','tr','th','td','sup','sub','blockquote','a']);
export function safeProblemHtml(value: unknown): string {
  if (typeof value !== 'string') return '';
  const $ = cheerio.load(value.slice(0, 250000));
  $('script,style,iframe,object,embed,svg,math,form,template').remove();
  $('body *').each((_, el) => {
    const tag = el.tagName;
    if (!allowed.has(tag)) { $(el).remove(); return; }
    for (const name of Object.keys(el.attribs || {})) {
      const href = $(el).attr(name);
      if (tag === 'a' && name === 'href' && href) {
        try { const u = new URL(href); if (u.protocol === 'https:') continue; } catch {}
      }
      $(el).removeAttr(name);
    }
    if (tag === 'a') $(el).attr('rel','noopener noreferrer');
  });
  return $('body').html() || '';
}
