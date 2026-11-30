'use strict';
// Vercel serverless entry: handles every /api/* request. Sessions, rate limits and content live in Supabase, so any function instance can serve any request.
const { createApp } = require('../lib/app');
const handle = createApp(process.env);
module.exports = (req, res) => handle(req, res);
