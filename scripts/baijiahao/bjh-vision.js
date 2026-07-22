const fs = require('fs');
const http = require('http');
const path = 'C:/Users/Administrator/Desktop/bjh-state.png';

const buf = fs.readFileSync(path);
const b64 = buf.toString('base64');

const options = {
  hostname: '100.64.0.1',
  port: 8090,
  path: '/mcp',
  method: 'POST',
  headers: { 'Content-Type': 'application/json' }
};

const body = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "tools/call",
  params: {
    name: "analyze_image",
    arguments: {
      image_b64: b64,
      prompt: "这是百家号编辑器的截图。请描述：1)标题框是否有文字？2)正文框是否有文字？3)底部有哪些按钮？4)右侧有哪些设置选项？5)有没有封面/图片相关的选项？6)有没有预览、存草稿、发布按钮？"
    }
  }
});

const req = http.request(options, res => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    try {
      const result = JSON.parse(data);
      console.log(result.result.content[0].text.slice(0, 1000));
    } catch(e) { console.log(data.slice(0, 500)); }
  });
});
req.write(body);
req.end();
