const http = require('http');

const server = http.createServer((req, res) => {
  res.writeHead(200, {'Content-Type': 'text/plain'});
  res.end('Test Server Running\n');
});

server.listen(3000, () => {
  console.log('Test server running on port 3000');
});

setInterval(() => {
  console.log('Server alive at', new Date().toLocaleTimeString());
}, 5000);
