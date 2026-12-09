#!/usr/bin/env sh
set -eu
cd "$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
if ! command -v node >/dev/null 2>&1; then
  echo "Instale o Node.js 24 LTS e tente novamente."
  exit 1
fi
node scripts/check-node.mjs
if [ ! -f node_modules/pg/package.json ]; then npm ci; fi
if [ ! -f dist/client/index.html ]; then npm run build; fi
echo "Abra http://localhost:3000 no Chrome ou Edge."
npm start

