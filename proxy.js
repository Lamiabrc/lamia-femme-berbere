'use strict';

const { next, rewrite } = require('@vercel/functions/middleware');
const { shareRewriteUrl } = require('./lib/partage-routing.cjs');

// CommonJS natif, comme le package : aucune compilation TypeScript ou import ESM.
module.exports = function proxy(request) {
  const target = shareRewriteUrl(request.url);
  return target ? rewrite(target) : next();
};
