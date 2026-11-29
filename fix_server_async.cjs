const fs = require('fs');
let file = fs.readFileSync('server.ts', 'utf8');

file = file.replace('const app = express();', 'async function startServer() {\nconst app = express();');
fs.writeFileSync('server.ts', file);
