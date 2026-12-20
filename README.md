## ContactCheck

ContactCheck is a service that helps non-profits better validate emails and phone numbers they collect at events from different donors and volunteers. 
Users upload a CSV file that includes the names, emails, and phone numbers collected from individuals. The file is uploaded and checked against the ApexVerify API. 

**For target browsers**, this application is built for desktop browsers, including Chrome, Firefox, and Safari. It also works on mobile devices, including iOS and Android browsers (Safari and Chrome). We recommend using ContactCheck on a computer as it is easier for uploading CSV files. 

## Documentation
The Developer Manual is located in the second half of this README (see the Developer Manual section below), and is saved in `docs/developer-manual.md`.

## Live Site (Vercel)
The application is live here: https://inst377-final-project-sigma.vercel.app/homePage.html 


## Developer Manual
This manual is intended to be used by developers who are taking over ContactCheck and need to understand how this system us built. It assumes the individual knows and understands JavaScript, Node.js, HTML, CSS, JSON, and general web application concepts. 

## How it works
1. The user uploads a CSV file on the home page. Columns must include name, email, and phone. The browser reads it with PapaParse.
2. For each row, the front end calls `POST /api/verify`. The server sends the email and phone number to the ApexVerify API and turns the results into a status/statistic (`ok`, `warn `, or `bad`) and a reason for the status/statistic.
3. The check is saved to Supabase once all rows are done being checked. To do this, the front end calls `POST /api/batches`.
4. The "Past Checks" list on the home page loads from `GET /api/batches`. Clicking one loads `GET /api/batches/:id`.

- The ApexVerify and Supabase keys only exist on the server and are never sent to the browser.  

### How to install application and dependencies
To install ContactCheck, you will first need:
- Node.js 22 and npm
- Git
- An ApexVerify account and API key (you can sign up at apexverify.com for the free email and phone checker. Free credits are limited, check the balance in the dashboard.)
- Supabase account and project

### Steps
1. Clone the repository by either the http or ssh.
2. After cloning, run `cd inst377-final-project` and `npm install`.
3. In Supabase, open the SQL editor and run the following query to create the batches and contact table. Allow the server's key to use them:
```
   create table batches (
     id biting generated always as identity primary key,
     filename text,
     country text,
     total int,
     ready_count int,
     check_count int,
     fix_count int,
     created_at timestamps default now()
   );
   create table contacts (
    id bigint generated always as identity primary key,
    batch_id bigint references batches(id) on delete cascade,
    name text,
    email text,
    phone text,
    status text,
    reason text
  );
  grant usage on schema public to anon;
  grant all on public.batches, public.contacts to anon;
  grant usage, select on all sequences in schema public to anon;
  alter table batches enable row level security;
  alter table contacts enable row level security;
  create policy "public access batches" on batches for all using (true) with check (true);
  create policy "public access contacts" on contacts for all using (true) with check (true);
```
4. Create a file names `.env` in the project main folder with these lines. Use the project URL and the public key from Supabase's API settings. Don't add quotes or spaces:
      ```
       APEXVERIFY_API_KEY=your-apexverify-key
       SUPABASE_URL=https://your-project-id.supabase.co
       SUPABASE_KEY=your-supabase-anon-key
      ```

## How to run the application on a server
To run the application locally:
`npm run dev` then `npm start`(plain server).
After `npm start` is working, open http://localhost:3001. Another program may already use port 3000 on your machine, which is why this project uses 3001. The port is set at the top of `index.js`

**On Vercel**
1. Push the repository to GitHub and import it as a new project in Vercel.
2. Under settings, then Environment Variables, add `APEXVERIFY_API_KEY`, `SUPABASE_URL`, and `SUPABASE_KEY`.
3. Deploy
`vercel.json` builds `index.js` with `@vercel/node` and sends every request to it, and Express serves the files in the public/ folder.

## How to run test for the software
There are no automated tests. `npm test` is a placeholder. Manual test were used to inspect and test the application:
1. Start the app and navigate to the home page.
2. Upload `docs/sample-contacts.csv` with the country set to United States (US).
3. Below are the expected results, totals should read 1 ready, 1 double-check, and 5 fix:
   | Row | Expected status |
   | --- | --- |
   |Maria Lopez (island@gmail.com) | Ready |
   |James Carter (gmial.com address) | Fix, "Invalid or unreachable" |
   | Tom Reyes (mailinator.com address) | Fix, "Disposable address" |
   | Priya Nair (info@umd.edu) | Check, "Shared inbox" |
   | Dee Walker ("not-an-email") | Fix, "Not a valid format" |
   | Sam Okafor (phone 2025550143) | Fix, "Not a valid format" |
   | Lee Park (phone 12345) | Fix, "Not a valid format" |
4. Confirm the message "Saved to past checks" appears and a new entry shows under "Past Checks", and rows exist in the `batches` and `contacts` tables in Supabase.
5. Click the entry in "Past Checks" to confirm the same results load from the database.
6. Running the sample file uses ApexVerify credits (5 email checks and 2 phone checks).

A row with both an email and a phone number takes the worse of the two statuses. If ApexVerify returns no `verification_result` (it does this for badly formatted input), the entry is treated as a format error.

## API for server application
the Express server in `index.js` exposes these routes. All request and response bodies are JSON.

| Method | Path | What it does |
| --- | --- | --- |
| GET | / | Serves `public/homePage.html`. Other files in the public/ folder are served statically. |
| POST | `/api/verify` | Checks one contact against the external ApexVerify API |
| POST | `/api/batches` | Saves a finished check to Supabase (write) |
| GET | `/api/batches` | Lists the 10 most recent saved checks (read) |
| GET | `/api/batches/:id` | Returns one saved check and all its contacts (read) |

**`POST /api/batches`**
- Body: `{ "filename": "list.csv", "country": "US", "results": [ { "name", "email", "phone", "status", "reason" } ] }`
- Success (200): the new row from the `batches` table, including its `id` and the ready, check and fix counts.
- Errors: 400 if `results` is empty or missing, 500 if Supabase rejects the write.

**`GET /api/batches`**
- Success (200): an array of up to 10 `batches` rows, newest first.
- Error: 500 if Supabase fails.

**`GET /api/batches/:id`**
- Success (200): `{ "batch": { ... }, "contacts": [ ... ] }`
- Errors: 404 if the id doesn't exist, 500 if Supabase fails.

### Database
Supabase (Postgres) has two tables:
- `batches`: one row per upload (id, filename, country, total, ready_count, check_count, fix_count, created_at)
- `contacts`: one row per checked contact (id, batch_id, name, email, phone, status, reason). Deleting a batch deletes its contacts.

## Bugs
- **Open database access**. The Supabase policies allow anyone with the site's key to read and write both tables. There are no user accounts, so every visitor sees every saved check.
- **Personal data stored in plain text**. Emails and phone numbers are saved as typed, and there is no way to delete a saved check from the app.
- **25-row limit**. Only the first 25 rows of a CSV are checked, because ApexVerify credits are limited and server-less functions have time limits.
- **Credits and outages**. Every row uses ApexVerify credits. If credits run out or the API is down, rows show "Could not be checked, try again."
- **Failed checks are saved as "check."** A row that could not be checked is stored with the same status as an uncertain one, so history cannot tell them apart.
- **Status rules are assumptions.** The mapping in toStatus is based on ApexVerify's documented fields and a few sample responses. Fields and values for phone results beyond live have not been tested.

## Roadmap for future deployment
1. Allow users to sign-in (for Supabase Auth) and restrict each user to their own saved checks.
2. Add a delete button for saved checks, and stop storing contact details longer than needed.
3. Download buttons for a clean list and follow-up list.
4. Check large files in batches with a real progress bar instead of stopping at 25 rows.
5. Cache verification results in Supabase to save ApexVerify credits on repeated contacts.
6. Filter results table by status.
7. Mark failed checks separately from uncertain ones. 

