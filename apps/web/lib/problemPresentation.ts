import {problemHasNativeText} from './practiceResources';

export function trustedIllustration(raw:string):boolean{
  try{
    const u=new URL(raw.startsWith('//')?'https:'+raw:raw);
    return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(
      ['espresso.codeforces.com','cdn.codeforces.com'].includes(u.hostname)||
      (['codeforces.com','www.codeforces.com'].includes(u.hostname)&&u.pathname.startsWith('/predownloaded/'))
    );
  }catch{return false;}
}

export function hasNativeStatement(html:string):boolean{
  // Older rows sometimes store placeholder copy. It is not the statement.
  const plain=html.replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/\s+/g,' ').trim();
  const unavailable=/^(no (?:problem )?description(?: available| provided)?|problem (?:description|details|statement) (?:unavailable|hidden|not available)|(?:native )?statement unavailable)(?: for this problem)?[.! ]*$/i.test(plain);
  if(!unavailable&&problemHasNativeText(html))return true;
  // A licensed illustration itself can carry the statement. Only recognized
  // original illustration hosts count here; never treat an iframe as content.
  return Array.from(html.matchAll(/<img\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*>/gi)).some(match=>trustedIllustration(match[1]||match[2]));
}

export type ConceptVisual='array'|'grid'|'graph'|'tree';
export function conceptForStatement(html:string):ConceptVisual|undefined{
  const text=html.replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/\s+/g,' ').slice(0,5000);
  const patterns:[ConceptVisual,RegExp][]=[
    ['array',/\b(?:given|have|contains?)\s+(?:(?:an?|the)\s+)?(?:integer\s+)?array\b/i],
    ['grid',/\b(?:given|have|contains?)\s+(?:(?:an?|the)\s+)?(?:rectangular\s+|square\s+|binary\s+)?(?:grid|matrix)\b/i],
    ['graph',/\b(?:given|have|contains?)\s+(?:(?:an?|the)\s+)?(?:undirected\s+|directed\s+|weighted\s+|unweighted\s+)?graph\b/i],
    ['tree',/\b(?:given|have|contains?)\s+(?:(?:an?|the)\s+)?(?:rooted\s+|binary\s+)?tree\b/i]
  ];
  const matches=patterns.filter(([,pattern])=>pattern.test(text));
  // Don't guess the concept from the title or choose between ambiguous structures.
  return matches.length===1?matches[0][0]:undefined;
}

export function safeVideoLink(raw:unknown):string|undefined{
  if(typeof raw!=='string'||raw.length>2048)return;
  try{
    const u=new URL(raw);
    return u.protocol==='https:'&&!u.username&&!u.password&&!u.port?u.href:undefined;
  }catch{return;}
}
