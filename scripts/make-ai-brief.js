#!/usr/bin/env node
/* make-ai-brief.js — builds ONE file to give to any AI (Claude, GPT, Gemini, ...) so it can add or verify content.
 *
 *   npm run ai-brief                      compact brief: instructions + schema + index of existing ids      -> ai-brief.md
 *   npm run ai-brief -- --full            same + the complete current JSON of every pack (best for VERIFY)
 *   npm run ai-brief -- --task verify     ends with a ready-made "verify everything" request
 *   npm run ai-brief -- --out my.md       choose the output file
 *
 * Paste / attach the generated file in a new chat, then add your request at the bottom (or use --task verify).
 * Save the AI's answer to a file and merge it with:  npm run import -- answer.txt
 */
'use strict';
const fs = require('fs'), path = require('path');
const { ROOT, loadData, Pack } = require('./lib');     // the brief text itself is built by ../catalog.js (Studio's "Copy AI prompt" uses the same code)

const args = process.argv.slice(2);
const full = args.includes('--full'), ti = args.indexOf('--task'), task = ti >= 0 ? args[ti + 1] : '';
const oi = args.indexOf('--out'), out = path.resolve(ROOT, oi >= 0 ? args[oi + 1] : 'ai-brief.md');

const data = loadData();
const md = Pack.makeBrief({
  instructions: fs.readFileSync(path.join(data.dir, 'AI_INSTRUCTIONS.md'), 'utf8'),
  schema: JSON.parse(fs.readFileSync(path.join(data.dir, 'schema', 'fitness.schema.json'), 'utf8')),
  files: data.files, full, task
});
fs.writeFileSync(out, md);
console.log('Wrote ' + path.relative(process.cwd(), out) + ' (' + Math.round(md.length / 1024) + ' KB, about ' + Math.round(md.length / 3.8 / 1000) + 'k tokens).');
console.log('Give this file to the AI. Save its answer, then run:  npm run import -- <answer file>');
