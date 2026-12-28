// Static test server that answers byte ranges (python's http.server does not, so <audio> cannot seek there).
// node tools/serve.js ROOT PORT
const http=require('http'), fs=require('fs'), path=require('path');
const [, , ROOT, PORT]=process.argv;
const TYPES={ '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.png':'image/png', '.jpg':'image/jpeg', '.mp3':'audio/mpeg' };
http.createServer((q,r)=>{ let f=path.join(ROOT,path.normalize(decodeURIComponent(q.url.split('?')[0]))); if (f.endsWith('/')) f+='index.html';
  fs.stat(f,(e,s)=>{ if (e||!s.isFile()){ r.writeHead(404); return r.end(); }
    const h={ 'Content-Type':TYPES[path.extname(f)]||'application/octet-stream', 'Accept-Ranges':'bytes' }, m=/bytes=(\d+)-(\d*)/.exec(q.headers.range||'');
    if (!m){ h['Content-Length']=s.size; r.writeHead(200,h); return fs.createReadStream(f).pipe(r); }
    const a=+m[1], b=m[2]?+m[2]:s.size-1; h['Content-Range']='bytes '+a+'-'+b+'/'+s.size; h['Content-Length']=b-a+1; r.writeHead(206,h); fs.createReadStream(f,{ start:a, end:b }).pipe(r); });
}).listen(+PORT,'127.0.0.1');
