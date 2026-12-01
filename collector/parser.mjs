import {createHash} from 'node:crypto';
import {moscowDay} from '../dist/core.js';
import {categories} from '../dist/data.js';
const VOID=new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
const IGNORED=new Set(['script','style','iframe','noscript','svg']);
export const decodeHTML=value=>String(value||'').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(all,key)=>{if(key[0]==='#'){const n=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):parseInt(key.slice(1),10);return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';}return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '}[key.toLowerCase()]||all;});
export function parseHTML(html){
 const root={tag:'root',attrs:{},children:[]},stack=[root];
 const tokens=String(html).matchAll(/<!--[\s\S]*?-->|<![^>]*>|<\/?[a-zA-Z][^>]*>|[^<]+/g);
 let count=0;
 for(const match of tokens){if(++count>150000)throw new Error('Страница слишком сложная.');const token=match[0];if(token.startsWith('<!--')||token.startsWith('<!'))continue;if(token.startsWith('</')){const name=token.match(/^<\/\s*([^\s>]+)/)?.[1]?.toLowerCase();for(let i=stack.length-1;i>0;i--)if(stack[i].tag===name){stack.length=i;break;}continue;}if(token[0]==='<'){const tag=token.match(/^<([^\s/>]+)/)?.[1]?.toLowerCase();if(!tag)continue;const attrs={};for(const a of token.slice(tag.length+1,-1).matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))attrs[a[1].toLowerCase()]=decodeHTML(a[2]??a[3]??a[4]??'');const node={tag,attrs,children:[]};stack.at(-1).children.push(node);if(!VOID.has(tag)&&!token.endsWith('/>')&&stack.length<100)stack.push(node);}else stack.at(-1).children.push(decodeHTML(token));}
 return root;
}
export function walk(node,predicate,result=[]){if(typeof node==='string'||IGNORED.has(node.tag))return result;if(predicate(node))result.push(node);for(const child of node.children)walk(child,predicate,result);return result;}
export const hasClass=(node,name)=>(node.attrs.class||'').split(/\s+/).includes(name);
export function nodeText(node){if(typeof node==='string')return node;if(IGNORED.has(node.tag))return '';if(node.tag==='br')return '\n';const text=node.children.map(nodeText).join('');return /^(p|div|h[1-6]|li|article|section|tr)$/.test(node.tag)?text+'\n':text;}
export const plainText=node=>nodeText(node).replace(/[ \t]+/g,' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim();
export function canonicalURL(value,base){try{const url=new URL(value,base);if(url.protocol!=='https:'||url.username||url.password||url.port&&url.port!=='443')return null;url.hash='';url.hostname=url.hostname.toLowerCase().replace(/^www\./,'');for(const key of [...url.searchParams.keys()])if(/^utm_|^(?:yclid|gclid|fbclid|from|ref|source)$/i.test(key))url.searchParams.delete(key);url.searchParams.sort();url.pathname=url.pathname.replace(/\/$/,'')||'/';return url.href;}catch{return null;}}
const eventWords=/опен[ -]?колл|open[ -]?call|кастинг|резиденци|преми[яию]|грант|стипенди|стажиров|стаж[её]р|internship|хакатон|конкурс|олимпиад|кейс[ -]?чемпионат|чемпионат|hackathon|competition|\bctf\b/i;
const callWords=/опен[ -]?колл|open[ -]?call|при[её]м\s+портфолио|присыла[йю]|отклик|подать\s+резюме|набор|ваканси|apply|регистрац|при[её]м\s+(?:заяв|работ)|подать\s+заяв|подач[аи]\s+заяв|заявк[аиу]|дедлайн|приглаша[ею]|участв|register|deadline/i;
export function isEventAnnouncement(text){if(/школьник|школьниц/i.test(text)&&!/студент|аспирант|магистрант|колледж|\bСПО\b/i.test(text))return false;return eventWords.test(text)&&callWords.test(text)&&!/(?:только|исключительно)\s+(?:для\s+)?школьник|для\s+школьников\s+\d|школьников\s+\d+\s*[-–]/i.test(text)&&!(/подвел[аи]?\s+итоги|подведены\s+итоги|поздравляем\s+победителей|уже\s+завершил[а-я]*|итоги\s+(?:конкурса|хакатона)/i.test(text)&&!/(?:открыт|начал[а-я]+|продл[её]н[а-я]*)\s+при[её]м|регистраци[яи]\s+открыт/i.test(text));}
const months=['январ','феврал','март','апрел','ма[йя]','июн','июл','август','сентябр','октябр','ноябр','декабр'];
function validDate(year,month,day){const iso=`${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;const parsed=new Date(iso+'T12:00:00Z');return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===iso?iso:null;}
export function extractDeadline(text){
 const windows=[...String(text).matchAll(/(?:дедлайн|(?:отклик(?:и|нуться)?|резюме)\s*(?:принимаются|принимаем|до|по)|при[её]м\s+(?:заявок|работ|портфолио)|(?:заявк[аиу]|работ[ыа])\s*(?:на\s+участие\s*)?(?:принимаются|принимаем|можно\s+подать|до|по)|регистраци[яию]\s*(?:открыта|продл[её]на|до|по|заканчивается)|подать\s+заявку|подач[аи]\s+заявок)[^\n!?]{0,150}/gi)].map(m=>m[0]);
 const found=[];
 for(const part of windows){
  const dates=[];
  for(const match of part.matchAll(/\b(\d{1,2})[./](\d{1,2})[./](20\d{2})\b/g)){const iso=validDate(+match[3],+match[2],+match[1]);if(iso)dates.push({iso,index:match.index});}
  const named=new RegExp('(\\d{1,2})\\s+('+months.map(x=>x+'[а-я]*').join('|')+')\\s+(20\\d{2})','gi');
  for(const match of part.matchAll(named)){const iso=validDate(+match[3],months.findIndex(m=>new RegExp('^'+m,'i').test(match[2]))+1,+match[1]);if(iso)dates.push({iso,index:match.index});}
  dates.sort((a,b)=>a.index-b.index);
  const bounded=dates.filter(d=>/(?:^|[\s:—–-])(?:до|по)\s*$/i.test(part.slice(0,d.index)));
  if(bounded.length)found.push(...bounded.map(d=>d.iso));
  else if(/дедлайн/i.test(part)&&dates[0])found.push(dates[0].iso);
 }
 const unique=[...new Set(found)];return {deadline:unique.length===1?unique[0]:null,deadlineConflict:unique.length>1,deadlineEvidence:windows.slice(0,3).map(s=>s.slice(0,180)),deadlineAt:null};
}
function classify(text){return /маркетинг|финанс|аудит|консалтинг|консультир|налог|юрид|эконом|\bHR\b|бизнес|менеджмент|продаж/i.test(text)&&!/хакатон|CTF|машинн.*обучен|программирован/i.test(text)?'Бизнес и маркетинг':/дизайн|творческ|театр|кинемат|сценар|изобразитель|музык/i.test(text)?'Творчество и дизайн':/инженер|научн|исследован|физик|хими|биолог|эколог|географ|медицин|фармацевт/i.test(text)?'Инженерия и наука':/эссе|гуманитар|социальн|волонт[её]р|истори|литератур/i.test(text)?'Общество и гуманитарные науки':/хакатон|\bIT\b|\bИТ\b|программирован|кибер|\bML\b|Data Science|MCP|CTF/i.test(text)?'ИТ и технологии':'Междисциплинарные';}
function eventType(text){return /стажиров|стаж[её]р|internship/i.test(text)?'Стажировка':/хакатон|hackathon/i.test(text)?'Хакатон':/кейс[ -]?чемпионат/i.test(text)?'Кейс-чемпионат':/олимпиад/i.test(text)?'Олимпиада':/чемпионат|CTF/i.test(text)?'Чемпионат':'Конкурс';}
export function extractInternshipDetails(text){
 const unpaid=/неоплачива|без\s+оплат[ыа]/i.test(text),paid=unpaid?false:/оплачиваем|зарплат|заработн|оклад|вознагражден/i.test(text)?true:null;
 const hours=String(text).match(/(?:от\s*)?(\d{1,2})(?:\s*[–—-]\s*\d{1,2})?\s*(?:час(?:ов|а)?|ч\.?)\s*(?:в\s*недел[юи]|\/\s*нед)/i),minimum=hours?Number(hours[1]):null;
 const duration=String(text).match(/(?:от\s*)?(\d{1,2})(?:\s*[–—-]\s*\d{1,2})?\s*месяц(?:а|ев)?/i)?.[0]||'';
 return {paid,minHours:minimum&&minimum<=40?minimum:null,duration:duration.slice(0,60),salaryText:paid===true?'Оплата упомянута в источнике; уточните условия':paid===false?'Без оплаты — по тексту источника':'Оплата не уточнена',intake:'program'};
}
function cleanTitle(text){return text.split('\n').map(s=>s.trim().replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\s📌➡️💡🔥]+/gu,'')).find(s=>s.length>=8&&eventWords.test(s))?.slice(0,150)||text.split('\n').find(s=>s.trim().length>8)?.trim().slice(0,150)||'Новый анонс';}
export function candidateFromText({text,title,url,links=[],publishedAt=null},source,now=new Date()){
 text=String(text||'').slice(0,16000);if(/анонс[ -]?канал|подписывай|подпишись/i.test(title||''))return null;if(!isEventAnnouncement((title||'')+'\n'+text))return null;
 const sourceUrl=canonicalURL(url,source.url);if(!sourceUrl)return null;
 const headline=title||cleanTitle(text);
 const type=source.topic==='internship'?'Стажировка':source.topic==='competition'?(source.eventType||'Конкурс'):eventType(eventWords.test(headline)?headline:text);
 const external=links.map(l=>canonicalURL(l,source.url)).filter(Boolean).filter(l=>!/^https:\/\/(?:t\.me|telegram\.me|vk\.com|max\.ru|clck\.ru)\//i.test(l));
 const primary=source.kind==='website'&&type==='Стажировка'?sourceUrl:external.find(l=>/form|regist|event|hack|contest|competition|profi|konkurs|dialog|artmasters|vikrf/i.test(l))||sourceUrl;
 const details=type==='Стажировка'?extractInternshipDetails(text):{};const deadlines=extractDeadline(text);const today=moscowDay(now);if(deadlines.deadline&&deadlines.deadline<today)return null;if(!deadlines.deadline&&publishedAt&&Number.isFinite(Date.parse(publishedAt))&&now.getTime()-Date.parse(publishedAt)>90*86400000)return null;return {id:'import-'+createHash('sha256').update(sourceUrl).digest('hex').slice(0,20),title:(title||cleanTitle(text)).slice(0,150),excerpt:text.slice(0,1200),textHash:createHash('sha256').update(text).digest('hex'),url:primary,canonicalUrl:primary,sourceUrl,sourceId:source.id,sourceName:source.name,sourceKind:source.kind,provenance:[{sourceId:source.id,name:source.name,url:sourceUrl}],publishedAt:publishedAt&&Number.isFinite(Date.parse(publishedAt))?new Date(publishedAt).toISOString():null,discoveredAt:now.toISOString(),lastSeenAt:now.toISOString(),category:categories.includes(source.categoryHint)?source.categoryHint:classify((title||'')+'\n'+text),type,...details,format:/онлайн/i.test(text)&&/очн|офлайн/i.test(text)?'Смешанный':/онлайн/i.test(text)?'Онлайн':/офлайн|очно/i.test(text)?'Очно':'Уточняется',...deadlines,status:'pending',reviewNote:'Автоматически найденный анонс. Требования и сроки нужно проверить.'};
}
export function parseTelegram(html,source,now=new Date()){
 const doc=parseHTML(html),messages=walk(doc,n=>hasClass(n,'tgme_widget_message')&&n.attrs['data-post']);
 if(!messages.length)throw new Error('Публичная история канала недоступна или её разметка изменилась.');
 const out=[];for(const message of messages.slice(-50)){const textNode=walk(message,n=>hasClass(n,'tgme_widget_message_text'))[0];if(!textNode)continue;const text=plainText(textNode);const date=walk(message,n=>n.tag==='time')[0]?.attrs.datetime;const item=candidateFromText({text,url:'https://t.me/'+message.attrs['data-post'],links:walk(textNode,n=>n.tag==='a').map(n=>n.attrs.href),publishedAt:date},source,now);if(item)out.push(item);}return out;
}
export function discoverWebsiteLinks(html,source){
 const doc=parseHTML(html),paths=new RegExp(source.detailPath),map=new Map();
 const scopes=source.linkPolicy==='heading'?walk(doc,n=>/^h[1-3]$/.test(n.tag)):[doc];
 for(const scope of scopes)for(const anchor of walk(scope,n=>n.tag==='a'&&n.attrs.href)){
  const url=canonicalURL(anchor.attrs.href,source.url);if(!url)continue;
  const u=new URL(url),title=plainText(anchor);
  if(u.hostname!==source.host||!paths.test(u.pathname)||!title||(!['path','heading'].includes(source.linkPolicy)&&!eventWords.test(title)))continue;
  if(!map.has(url)||title.length>map.get(url).title.length)map.set(url,{url,title:title.slice(0,150)});
 }
 return [...map.values()].slice(0,12);
}
export function parseWebsiteDetail(html,source,url,title,now=new Date()){const doc=parseHTML(html),main=walk(doc,n=>n.tag==='main'||n.tag==='article')[0]||doc;const h1=walk(main,n=>n.tag==='h1')[0];let text=plainText(main);if(h1){const offset=text.indexOf(plainText(h1));if(offset>=0)text=text.slice(offset);}const links=walk(main,n=>n.tag==='a'&&n.attrs.href).map(n=>n.attrs.href);return candidateFromText({text,title:source.eventTitle||(h1?plainText(h1):title),url,links},source,now);}
export function parseFeed(xml,source,now=new Date()){const normalized=String(xml).replace(/<link>/gi,'<feedlink>').replace(/<\/link>/gi,'</feedlink>').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,(_,s)=>s.replace(/</g,'&lt;').replace(/>/g,'&gt;'));const doc=parseHTML(normalized),items=walk(doc,n=>n.tag==='item'||n.tag==='entry');return items.map(item=>{const title=plainText(walk(item,n=>n.tag==='title')[0]||{tag:'x',children:[]}),link=walk(item,n=>n.tag==='link'||n.tag==='feedlink')[0],url=link?.attrs.href||plainText(link||{tag:'x',children:[]}),desc=walk(item,n=>['description','summary','content','content:encoded'].includes(n.tag))[0],text=desc?plainText(parseHTML(plainText(desc))):plainText(item);return candidateFromText({title,text,url,links:[]},source,now);}).filter(Boolean);}
