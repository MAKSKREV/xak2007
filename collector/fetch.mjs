export function allowedURL(input,source){const url=new URL(input);const host=url.hostname.toLowerCase();const expected=source.kind==='telegram'?'t.me':source.host;return url.protocol==='https:'&&!url.username&&!url.password&&(!url.port||url.port==='443')&&(host===expected||source.kind!=='telegram'&&host==='www.'+expected);}
export async function fetchDocument(input,source,{fetchImpl=fetch,headers={},timeout=8000,maxBytes=2000000}={}){
 let url=input;
 for(let redirects=0;redirects<4;redirects++){
  if(!allowedURL(url,source))throw new Error('Источник перенаправил запрос за пределы разрешённого сайта.');
  const response=await fetchImpl(url,{headers:{'User-Agent':'VnePary/0.4 (student event collector)','Accept':'text/html,application/xhtml+xml,application/rss+xml,application/atom+xml;q=0.9',...headers},redirect:'manual',signal:AbortSignal.timeout(timeout)});
  if([301,302,303,307,308].includes(response.status)){const location=response.headers.get('location');if(!location)throw new Error('Перенаправление без адреса.');url=new URL(location,url).href;continue;}
  if(response.status===304)return {notModified:true,etag:response.headers.get('etag'),lastModified:response.headers.get('last-modified'),url};
  if(!response.ok)throw new Error('Источник ответил HTTP '+response.status+'.');
  const type=response.headers.get('content-type')||'';
  if(!/text\/html|application\/(?:xhtml\+xml|rss\+xml|atom\+xml|xml)|text\/xml/i.test(type))throw new Error('Источник вернул неподдерживаемый тип данных.');
  const declared=Number(response.headers.get('content-length'));if(declared>maxBytes)throw new Error('Страница превышает допустимый размер.');
  let bytes=0;const chunks=[];const reader=response.body?.getReader();if(!reader)throw new Error('Источник вернул пустой ответ.');try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>maxBytes)throw new Error('Страница превышает допустимый размер.');chunks.push(value);}}catch(err){await reader.cancel();throw err;}finally{reader.releaseLock();}
  const body=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.length;}
  return {html:new TextDecoder('utf-8').decode(body),etag:response.headers.get('etag'),lastModified:response.headers.get('last-modified'),url,contentType:type};
 }
 throw new Error('Слишком много перенаправлений.');
}
export function publicError(error){if(error?.name==='TimeoutError'||error?.name==='AbortError')return 'Источник не ответил вовремя. Повторим при следующем запуске.';if(error?.cause?.code==='ENOTFOUND'||error?.cause?.code==='EAI_AGAIN'||/ENOTFOUND|EAI_AGAIN/.test(error?.message||''))return 'Нет доступа к DNS или сети. Проверьте соединение сервера.';if(error?.message==='fetch failed')return 'Не удалось соединиться с источником.';return String(error?.message||'Ошибка загрузки.').replace(/https?:\/\/\S+/g,'[адрес источника]').slice(0,240);}
