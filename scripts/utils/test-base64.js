const fs = require('fs');
const path = 'C:/Users/Administrator/.claude/toutiao-mcp-test.png';

// 1. 读文件转 Base64
const buf = fs.readFileSync(path);
const b64 = buf.toString('base64');
console.log('size:', buf.length, 'bytes, base64 len:', b64.length);

// 2. 检查是否为合法图片�?const isJpeg = buf[0] === 0xFF && buf[1] === 0xD8;
const isPng = buf[0] === 0x89 && buf[1] === 0x50;
console.log('jpeg:', isJpeg, 'png:', isPng);

console.log('first 100 chars of b64:', b64.slice(0,100));

