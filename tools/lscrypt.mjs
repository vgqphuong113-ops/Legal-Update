// Mã hóa / giải mã dữ liệu chuyên mục LS Group và E1 (AES-256-GCM).
// Khóa đọc từ biến môi trường LS_KEY (base64url, 32 byte). Không ghi khóa vào kho.
//   LS_KEY=... node tools/lscrypt.mjs enc data.json data/ls/ten.enc
//   LS_KEY=... node tools/lscrypt.mjs dec data/ls/ten.enc ra.json
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
const [,,mode,src,dst]=process.argv;
const key=Buffer.from((process.env.LS_KEY||'').replace(/-/g,'+').replace(/_/g,'/'),'base64');
if(key.length!==32||!['enc','dec'].includes(mode)||!src||!dst){console.error('Cách dùng: LS_KEY=<khóa> node tools/lscrypt.mjs enc|dec <nguồn> <đích>');process.exit(1)}
if(mode==='enc'){
  const txt=readFileSync(src,'utf8');JSON.parse(txt);
  const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);
  const ct=Buffer.concat([c.update(txt,'utf8'),c.final(),c.getAuthTag()]);
  writeFileSync(dst,Buffer.concat([iv,ct]).toString('base64'));
}else{
  const u=Buffer.from(readFileSync(src,'utf8').trim(),'base64');
  const d=createDecipheriv('aes-256-gcm',key,u.subarray(0,12));d.setAuthTag(u.subarray(u.length-16));
  writeFileSync(dst,Buffer.concat([d.update(u.subarray(12,u.length-16)),d.final()]).toString('utf8'));
}
