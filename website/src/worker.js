// src/worker.js
// ----------------------------------------------------------------------------
// The Cloudflare Worker behind the Zoomy website.
//   - Every normal page/file (index.html, sfx/*.wav) is served straight from
//     the public/ folder by Cloudflare ("static assets"). This code never runs for those.
//   - Only /api/signup reaches this code: it saves sign-up emails into D1.
//
// How it works (think of it like a tiny C program with one main() per request):
//   1. The browser POSTs JSON like {"email": "you@example.com"} to /api/signup
//   2. We check the email looks real (like validating input with scanf in C)
//   3. We INSERT it into a D1 database (D1 = SQLite hosted by Cloudflare)
//   4. We reply with JSON: {"ok": true, "status": "new" | "existing"}
//
// "env.DB" is the database. It's connected in wrangler.toml (binding = "DB").
// ----------------------------------------------------------------------------

// Small helper: send a JSON reply with a status code (200 = fine, 400 = your fault, 500 = our fault)
function reply(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store", // never cache sign-up answers
    },
  });
}

// Simple email check: something@something.something, no spaces, not too long.
// (Real-world emails are messy, so this is deliberately loose, like R's grepl with a basic pattern.)
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// handleSignup runs when the form is submitted (a POST to /api/signup).

async function handleSignup(request, env) {
  // --- 1. Read the body. Accept JSON (our page) or a normal HTML form post. ---
  let data = {};
  try {
    const type = request.headers.get("content-type") || "";
    if (type.includes("application/json")) {
      data = await request.json();
    } else {
      const form = await request.formData();
      data = Object.fromEntries(form);
    }
  } catch {
    return reply({ ok: false, error: "We couldn't read that sign-up. Refresh the page and try again." }, 400);
  }

  // --- 2. Spam trap ("honeypot"). The form has a hidden "website" field humans never see.
  // Bots fill in every field, so if it has a value we pretend it worked and save nothing. ---
  if (data.website) {
    return reply({ ok: true, status: "new" });
  }

  // --- 3. Clean and validate the email. Lowercase so "Sam@X.com" and "sam@x.com" count once. ---
  const email = String(data.email || "").trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return reply({ ok: false, error: "Enter an email address like you@example.com." }, 400);
  }

  // Where the sign-up came from (only short, plain labels allowed) and the visitor's country,
  // which Cloudflare gives us for free in request.cf (no extra lookup needed).
  const source = String(data.source || "website").replace(/[^a-z0-9-]/gi, "").slice(0, 40) || "website";
  const country = (request.cf && request.cf.country) || null;

  // --- 4. Save it. If the database isn't connected yet, say so clearly instead of crashing. ---
  if (!env.DB) {
    return reply({ ok: false, error: "Sign-ups aren't connected yet. The site owner needs to link the database." }, 500);
  }

  try {
    // "ON CONFLICT(email) DO NOTHING" means a repeat email is ignored instead of erroring.
    // The "?" placeholders + bind() stop SQL injection (same idea as prepared statements in any language).
    const result = await env.DB
      .prepare(
        "INSERT INTO signups (email, source, country, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(email) DO NOTHING"
      )
      .bind(email, source, country, new Date().toISOString())
      .run();

    // meta.changes = how many rows were added. 0 means the email was already there.
    const isNew = result.meta && result.meta.changes > 0;
    return reply({ ok: true, status: isNew ? "new" : "existing" });
  } catch (err) {
    console.error("signup insert failed", err); // shows up in Cloudflare's logs
    return reply({ ok: false, error: "Something went wrong saving your email. Try again in a minute." }, 500);
  }
}

// ---------------------------------------------------------------------------
// The Worker's entry point: like main() in C, Cloudflare calls fetch() for every
// request that isn't a file in public/.
// ---------------------------------------------------------------------------
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/signup") {
      if (request.method === "POST") return handleSignup(request, env);
      return reply({ ok: false, error: "Use POST to sign up." }, 405);
    }

    // Anything else (e.g. a mistyped link): let Cloudflare's file server answer (usually a 404).
    return env.ASSETS.fetch(request);
  },
};
