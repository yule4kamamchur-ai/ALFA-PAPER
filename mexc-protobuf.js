// Minimal, bounded decoder for the documented public Futures market channels.
// Wire numbers: mexcdevelop/websocket-future-proto, ContractWrapper, WsKLine,
// TickerDetail and QuotationEnums. No dependencies, credentials or private channels.
export const MEXC_PROTOBUF_WS='wss://contract.mexc.com/edge?Trans-Protocol=Protobuf';
const MAX=1024*1024;
const decoder=new TextDecoder('utf-8',{fatal:true});
const intervals={1:'Second1',2:'Min1',3:'Min5',4:'Min15',5:'Min30',6:'Min60',7:'Hour4',8:'Hour8',9:'Day1',10:'Week1',11:'Month1'};
const positiveDecimal=x=>typeof x==='string'&&x.length<=64&&/^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(x)&&Number.isFinite(Number(x))&&Number(x)>0;
const sym=x=>typeof x==='string'&&/^[A-Z0-9]{2,18}_USDT$/.test(x);
function integer(v){if(typeof v!=='bigint'||v>BigInt(Number.MAX_SAFE_INTEGER))throw Error('integer');return Number(v);}
function fields(buffer,known){
  if(buffer.byteLength>MAX)throw Error('frame too large');
  let i=0;const out=new Map();
  function varint(){
    let val=0n;
    for(let shift=0n;shift<=63n;shift+=7n){
      if(i>=buffer.length)throw Error('truncated');
      const b=buffer[i++];
      if(shift===63n&&b>1)throw Error('varint overflow');
      val|=BigInt(b&127)<<shift;
      if(!(b&128))return val;
    }
    throw Error('varint overflow');
  }
  while(i<buffer.length){
    const tag=integer(varint()),field=Math.floor(tag/8),wire=tag%8;
    if(field<1||field>536870911)throw Error('field');
    let val;
    if(wire===0)val=varint();
    else if(wire===2){const n=integer(varint());if(n>buffer.length-i)throw Error('truncated');val=buffer.subarray(i,i+n);i+=n;}
    else if(wire===1||wire===5){const n=wire===1?8:4;if(n>buffer.length-i)throw Error('truncated');i+=n;}
    else throw Error('unsupported wire');
    if(Object.hasOwn(known,field)){
      if(known[field]!==wire||out.has(field))throw Error('field conflict');
      out.set(field,val);
    }
    // ContractWrapper oneof cannot truthfully be both a known and a private/
    // unrelated payload. Reject unrelated length-delimited payloads instead.
    else if(known===wrapperTypes&&wire===2&&field>=1001&&field<3000)throw Error('unknown payload');
  }
  return out;
}
const wrapperTypes={1:2,2:2,3:0,2017:2,2101:2};
function text(f,n,required=true){
  const b=f.get(n);if(!b){if(required)throw Error('missing text');return undefined;}
  if(b.byteLength>512)throw Error('text too long');return decoder.decode(b);
}
function time(v){
  const n=integer(v);const ms=n<10_000_000_000?n*1000:n;
  if(!Number.isSafeInteger(ms)||ms<=0)throw Error('timestamp');
  return ms;
}
export function validServerStamp(stamp,now=Date.now()){
  return Number.isSafeInteger(stamp)&&stamp>0&&stamp<=now+5000&&now-stamp<=30000;
}
export function isCurrentCandle(t,step,now=Date.now()){
  return Number.isSafeInteger(t)&&Number.isSafeInteger(step)&&step>0&&t===Math.floor(now/1000/step)*step;
}
export function decodeMexcFrame(raw){
  try{
    if(typeof raw==='string'){
      if(raw.length>MAX)return null;
      const m=JSON.parse(raw);
      return m&&typeof m==='object'&&!Array.isArray(m)&&typeof m.channel==='string'?m:null;
    }
    const u=raw instanceof Uint8Array?raw:raw instanceof ArrayBuffer?new Uint8Array(raw):null;
    if(!u||!u.length||u.length>MAX)return null;
    const f=fields(u,wrapperTypes),channel=text(f,2),symbol=text(f,1,false);
    if(f.has(2017)===f.has(2101))return null;
    const ts=time(f.get(3));
    if(channel==='push.kline'&&f.has(2101)){
      const k=fields(f.get(2101),{1:2,2:0,3:0,4:2,5:2,6:2,7:2,8:2,9:2});
      const s=text(k,1),interval=intervals[integer(k.get(2))],t=integer(k.get(3));
      if(!sym(s)||(symbol&&symbol!==s)||!interval||t<=0||t>=10_000_000_000)return null;
      const data={symbol:s,interval,t,o:text(k,4),c:text(k,5),h:text(k,6),l:text(k,7)};
      if(![data.o,data.c,data.h,data.l].every(positiveDecimal)||Number(data.l)>Math.min(Number(data.o),Number(data.c))||Number(data.h)<Math.max(Number(data.o),Number(data.c)))return null;
      for(const [i,name] of [[8,'a'],[9,'q']]){const v=text(k,i,false);if(v!==undefined)data[name]=v;}
      return {channel,symbol:s,ts,data};
    }
    if(channel==='push.ticker'&&f.has(2017)){
      const k=fields(f.get(2017),{1:2,2:2,3:2,12:0});
      const s=text(k,1),lastPrice=text(k,2),riseFallRate=text(k,3,false);
      if(!sym(s)||(symbol&&symbol!==s)||!positiveDecimal(lastPrice))return null;
      const data={symbol:s,lastPrice};
      if(riseFallRate!==undefined&&riseFallRate!==''&&Number.isFinite(Number(riseFallRate)))data.riseFallRate=riseFallRate;
      if(k.has(12))data.timestamp=time(k.get(12));
      return {channel,symbol:s,ts,data};
    }
    return null;
  }catch(_){return null;}
}
