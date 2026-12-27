'use strict';
// Vercel serverless entry for every /api/* request. vercel.json rewrites /api/(.*) here: outside Next.js a
// catch-all filename such as api/[...path].js only matches ONE path segment, so /api/items/projects would 404.
// Sessions, rate limits and content live in Supabase, so any function instance can serve any request.
const { createApp } = require('../lib/app');
const handle = createApp(process.env);
module.exports = (req, res) => handle(req, res);
