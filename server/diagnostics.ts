import { createServer } from 'node:http';

/** Separate Unix socket: never attached to the public HTTP handler or TCP. */
export function diagnosticSocket(path:string,snapshot:()=>unknown){
  const server=createServer({requestTimeout:2000,headersTimeout:2000,keepAliveTimeout:1,maxHeaderSize:2048},(req,res)=>{
    res.setHeader('Connection','close');res.setHeader('Cache-Control','no-store');
    if(req.method!=='GET'){res.writeHead(405,{Allow:'GET'});res.end();return;}
    if(req.url!=='/snapshot'){res.writeHead(404);res.end();return;}
    try{
      const data=JSON.stringify(snapshot());if(Buffer.byteLength(data)>2*1024*1024)throw Error('Bound exceeded');
      res.writeHead(200,{'Content-Type':'application/json'});res.end(data);
    }catch{res.writeHead(503);res.end('{"error":"diagnostics_unavailable"}');}
  });
  server.maxConnections=2;
  return{listen:()=>new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(path,async()=>{
    try{const {chmod}=await import('node:fs/promises');await chmod(path,0o600);resolve();}catch(error){server.close();reject(error);}
  });}),close:()=>new Promise<void>(resolve=>{server.close(()=>resolve());server.closeAllConnections();})};
}
