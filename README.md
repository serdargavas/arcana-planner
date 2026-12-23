# Arcana Planner

Card planner for AION 2 Global (Gladiator). A static page with no build step, plus a small Supabase database for the shared build list.

## Set up

1. Run `supabase/schema.sql` once in the Supabase SQL editor.
2. Put the project URL and the publishable key in `config.js`. With an empty `url` the page works without the list.
3. Serve the folder from any static host, such as GitHub Pages.

Locally: `python3 -m http.server`, then open http://localhost:8000.

## How sharing works

Anyone can look at every build and create one. Changing a build takes its secret. The database stores only a bcrypt hash of it, so a lost secret cannot be recovered, only replaced:

```sql
update public.builds set secret_hash = extensions.crypt('new secret', extensions.gen_salt('bf', 9)) where id = 'name in lower case';
```

Visitors cannot read or write the table, only call the functions granted in the schema. The build with `main = true` opens first.

Card and skill art belongs to NCSOFT.
