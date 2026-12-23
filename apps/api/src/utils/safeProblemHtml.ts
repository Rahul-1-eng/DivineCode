import * as cheerio from 'cheerio';
const allowed = new Set(['p','div','span','h1','h2','h3','h4','ul','ol','li','pre','code','strong','b','em','i','br','hr','table','thead','tbody','tr','th','td','sup','sub','blockquote','a','img']);
export function safeProblemHtml(value: unknown): string {
  if (typeof value !== 'string') return '';
  const $ = cheerio.load(value.slice(0, 250000));
  $('script,style,iframe,object,embed,svg,math,form,template').remove();
  $('body *').each((_, el) => {
    const tag = el.tagName;
    if (!allowed.has(tag)) { $(el).remove(); return; }
    if(tag==='img'){
      const raw=$(el).attr('src')||'',alt=($(el).attr('alt')||'Problem illustration').slice(0,250);
      try{
        const u=new URL(raw.startsWith('//')?'https:'+raw:raw);
        // Only public Codeforces illustration hosts, not arbitrary remote embeds.
        const cdn=u.hostname==='espresso.codeforces.com'||u.hostname==='cdn.codeforces.com';
        const publicFile=(u.hostname==='codeforces.com'||u.hostname==='www.codeforces.com')&&u.pathname.startsWith('/predownloaded/');
        if(u.protocol!=='https:'||u.port||u.username||u.password||(!cdn&&!publicFile)){ $(el).remove();return; }
        for(const name of Object.keys(el.attribs||{}))$(el).removeAttr(name);
        $(el).attr({src:u.href,alt,loading:'lazy',decoding:'async',referrerpolicy:'no-referrer'});
      }catch{$(el).remove();}
      return;
    }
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
