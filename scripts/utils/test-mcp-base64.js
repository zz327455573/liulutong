const fs = require('fs');
const http = require('http');
const path = 'C:/Users/Administrator/.claude/toutiao-mcp-test.png';

const buf = fs.readFileSync(path);
const b64 = buf.toString('base64');

// Tailscale IP to CVM
const options = {
  hostname: '100.64.0.1',
  port: 8090,
  path: '/mcp',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
  }
};

const body = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "tools/call",
  params: {
    name: "analyze_image",
    arguments: {
      image_b64: b64,
      prompt: "这张图片显示的是什么界面？详细描述内容�?
    }
  }
});

console.log('body length:', body.length);
const req = http.request(options, res => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    console.log('status:', res.statusCode);
    console.log('response length:', data.length);
    console.log('first 500 chars:', data.slice(0, 500));
  });
});

req.on('error', e => console.error('error:', e.message));
req.write(body);
req.end();

