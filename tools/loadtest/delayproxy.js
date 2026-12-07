// DB までの往復を遅くする中継（Render シンガポール ⇔ TiDB 東京 のおよそ 70ms をまねる）
const net = require('net');
const [listen, target, oneway] = [Number(process.argv[2]), Number(process.argv[3]), Number(process.argv[4] || 35)];
net.createServer((c) => {
  const s = net.connect(target, '127.0.0.1');
  c.on('data', (d) => setTimeout(() => s.write(d), oneway));
  s.on('data', (d) => setTimeout(() => c.write(d), oneway));
  const end = () => { c.destroy(); s.destroy(); };
  c.on('error', end); s.on('error', end); c.on('close', end); s.on('close', end);
}).listen(listen, () => console.log('proxy', listen, '->', target, oneway + 'ms'));
