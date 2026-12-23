# Arcana Planner

Card planner for AION 2 Global (Gladiator). A static page with no build step, plus a small Supabase database for the shared build list.

## Set up

1. Run `supabase/schema.sql` once in the Supabase SQL editor.
2. Put the project URL and the publishable key in `config.js`. With an empty `url` the page works without the list.
3. Serve the folder from any static host, such as GitHub Pages.

Locally: `python3 -m http.server`, then open http://localhost:8000.

## How sharing works

The first browser to save a name owns it. It keeps a random key, and the database stores only the key's hash. Visitors cannot read or write the table, only call the four functions in the schema. To remove someone's build, delete its row in Supabase.

Card and skill art belongs to NCSOFT.
