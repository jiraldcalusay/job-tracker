// Point clasp at the Apps Script project that belongs to your sheet.
// Usage: npm run link -- <SCRIPT_ID>
// (Script ID: open the sheet > Extensions > Apps Script > Project Settings.)
import fs from 'node:fs';

const id = (process.argv[2] || '').trim();
if (!/^[\w-]{20,}$/.test(id)) {
  console.error('Usage: npm run link -- <SCRIPT_ID>\nFind it in the Apps Script editor under Project Settings > IDs > Script ID.');
  process.exit(1);
}
fs.writeFileSync('.clasp.json', JSON.stringify({ scriptId: id, rootDir: 'src' }, null, 2) + '\n');
console.log('Linked .clasp.json to script ' + id + '. Next: npx clasp login, then npm run deploy');
