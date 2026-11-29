const fs = require('fs');
let file = fs.readFileSync('server.ts', 'utf8');

const top = fs.readFileSync('fix_server.cjs', 'utf8').split('const correctTop = `')[1].split('`;')[0];

const appExpressIdx = file.indexOf('const app = express();');
file = top + "\n\n" + file.substring(appExpressIdx);

fs.writeFileSync('server.ts', file);
