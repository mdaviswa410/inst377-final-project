const express = require('express');
const bodyParser = require('body-parser');
const dotenv = require('dotenv');

const app = express();
const port = 3001;
dotenv.config();
const supabaseClient = require('@supabase/supabase-js');
const supabase = supabaseClient.createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

app.use(bodyParser.json());
app.use(express.static(__dirname + '/public'));

app.get('/', (req, res) => {
  res.sendFile('public/homePage.html', { root: __dirname });
});


// api key and status logic
const api_url = "https://api.apexverify.com/v1/unit";
async function verifyOne(type, unit, country) {
    const response = await fetch (api_url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-API-KEY":process.env.APEXVERIFY_API_KEY
        },
        body: JSON.stringify({ type: type, unit: unit, target_country: country})
    });

    if (!response.ok) {
        throw new Error("ApexVerify returned " + response.status);
    }
    const data = await response.json();

    if (!data.verification_result) {
        return { is_syntax_error: true };
    }
    return data.verification_result;
    
}

function toStatus(r) {
    if (r.is_syntax_error) return { status: "bad", reason: "Not a valid format" };
    if (r.is_disposable) return { status: "bad", reason: "Disposable address" };
    if (r.wrong || r.valid === false) return { status: "bad", reason: "Invalid or unreachable" };
    if (r.is_role) return { status: "warn", reason: "Shared inbox, may not reach one person" };
    if (r.is_catch_all) return { status: "warn", reason: "Server accepts all mail, can't confirm this inbox" };
    if (r.unknown) return { status: "warn", reason: "Could not be confirmed" };
    if (r.status && r.status !== "live") return { status: "warn", reason: "Number may not be active" };
    if (r.quality && r.quality !== "good") return { status: "warn", reason: "Lower quality result" };
    return { status: "ok", reason: "Looks good" };
}

app.post('/api/verify', async (req, res) => {
    const { name, email, phone, country } = req.body;

    if (!email && !phone) {
        return res.status(400).json({error: "Need an email or phone number"});
    }

    try {
        const checks = [];
        if (email) checks.push(verifyOne("email", email, country).then(r => ({ label: "Email", ...toStatus(r) })));
        if (phone) checks.push(verifyOne("phone", phone, country).then(r => ({ label: "Phone", ...toStatus(r) })));
        const done = await Promise.all(checks);
        const rank = { ok: 0, warn: 1, bad: 2 };
        let worst = "ok";
        for (const c of done) {
            if (rank[c.status] > rank[worst]) worst = c.status;
        }

        res.status(200).json({
            name: name,
            email: email,
            phone: phone,
            status: worst,
            reason: done.map(c => c.label + ": " + c.reason).join("; ")
        });
    } catch (error) {
      console.log("Error: " + error.message);
        res.status(502).json({error: "Verification service failed" });
    }
});

// save a finished check
app.post('/api/batches', async (req, res) => {
    const { filename, country, results } = req.body;

    if (!Array.isArray(results) || results.length === 0) {
        return res.status(400).json({error: "No results to save" });
    }

    let ready = 0;
    let check = 0;
    let fix = 0;
    for (const r of results) {
        if (r.status == 'ok') ready++;
        else if (r.status === 'warn') check++;
        else fix++;
    }

    const { data: batch, error } = await supabase
    .from('batches')
    .insert([{
        filename: filename,
        country: country,
        total: results.length,
        ready_count: ready,
        check_count: check,
        fix_count: fix,
    }])
    .select()
    .single();

    if (error) {
        console.log('Error: ' + JSON.stringify(error));
        return res.status(500).json({ error: "Could not save this check" });
    }

    const rows = results.map((r) => ({
        batch_id: batch.id,
        name: r.name,
        email: r.email,
        phone: r.phone,
        status: r.status,
        reason: r.reason,
    }));
    
    const { error: contactsError } = await supabase.from('contacts').insert(rows);

    if (contactsError) {
        console.log('Error: ' + JSON.stringify(contactsError));
        return res.status(500).json({ error: "Count not save the contacts"});
    }

    res.json(batch);
});

// list 10 recent checks
app.get('/api/batches', async (req, res) => {
  const { data, error } = await supabase
    .from('batches')
    .select()
    .order('created_at', { ascending: false })
    .limit(10);

  if (error) {
    console.log('Error: ' + JSON.stringify(error));
    return res.status(500).json({ error: 'Could not load past checks' });
  }
  res.json(data);
});

// one saved check with all its contacts
app.get('/api/batches/:id', async (req, res) => {
  const id = req.params.id;

  const { data: batch, error } = await supabase
    .from('batches')
    .select()
    .eq('id', id)
    .single();

  if (error) {
    console.log('Error: ' + JSON.stringify(error));
    return res.status(404).json({ error: 'Check not found' });
  }

  const { data: contacts, error: contactsError } = await supabase
    .from('contacts')
    .select()
    .eq('batch_id', id)
    .order('id');

  if (contactsError) {
    console.log('Error: ' + JSON.stringify(contactsError));
    return res.status(500).json({ error: 'Could not load the contacts' });
  }

  res.json({ batch: batch, contacts: contacts });
});

app.listen(port, () => {
  console.log(`App is available on port: ${port}`);
});
