const base = process.env.LOAD_BASE || 'http://127.0.0.1:30080';
const dur = Number(process.argv[2] || 420) * 1000;
const start = Date.now();
const counts = { slow: 0, fail: 0, menu: 0, err: 0 };
process.on('unhandledRejection', () => counts.err++);
const alive = () => Date.now() - start < dur;
const fire = (path, key) => { if (!alive()) return; fetch(base + path).then(r => r.text()).then(() => counts[key]++).catch(() => counts.err++); };
const slowTimer = setInterval(() => fire('/api/slow?ms=1500', 'slow'), 150);
const failTimer = setInterval(() => fire('/api/fail', 'fail'), 600);
const menuTimer = setInterval(() => fire('/api/menu', 'menu'), 300);
const report = setInterval(() => console.log(new Date().toISOString(), JSON.stringify(counts)), 30000);
setTimeout(() => { clearInterval(slowTimer); clearInterval(failTimer); clearInterval(menuTimer); clearInterval(report); console.log('LOAD DONE', new Date().toISOString(), JSON.stringify(counts)); process.exit(0); }, dur);

