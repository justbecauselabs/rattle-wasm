const Bench = require('./suite.js');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const binaries = Object.fromEntries(
  ['translated', 'rust', 'zero'].map((id) => [
    id,
    readFileSync(join(__dirname, '../build', id + '.wasm')),
  ]),
);
module.exports = binaries;
if (require.main === module)
  Bench.run(binaries, Number(process.argv[2] || 4096))
    .then((report) => {
      if (process.argv.includes('--json'))
        console.log(JSON.stringify(report, null, 2));
      else {
        console.log(
          'Median µs per batch of',
          report.records,
          'records. Copy includes both directions.',
        );
        console.table(
          Object.fromEntries(
            Object.entries(report.results).map(([kind, { timings }]) => [
              kind,
              Object.fromEntries(
                Object.entries(timings).map(([key, t]) => [
                  key,
                  t.medianUs.toFixed(3),
                ]),
              ),
            ]),
          ),
        );
      }
    })
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    });
