const fs = require('node:fs');
const path = require('node:path');

// Each test owns only its newly created directory. Child processes close
// before normal process exit, including when an assertion failed.
module.exports = function testDirectory(prefix) {
  fs.mkdirSync('build', {recursive:true});
  const dir = fs.mkdtempSync(path.resolve('build', prefix));
  process.once('exit', () => {
    if (process.cwd() === dir) process.chdir(path.dirname(path.dirname(dir)));
    fs.rmSync(dir, {recursive:true, force:true, maxRetries:5, retryDelay:100});
  });
  return dir;
};
