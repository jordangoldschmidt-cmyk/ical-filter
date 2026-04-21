// Netlify serverless function: deploys a Cloudflare Worker that filters an iCal feed

export async function handler(event) {
  // Handle CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: corsHeaders(), body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return respond(405, { error: 'Method not allowed' });
  }

  try {
    const {
      icalUrl,
      calName,
      calDescription,
      ignoreSummary,
      ignoreDescription,
      importEmptySummary,
      importEmptyDescription,
      clientEmail
    } = JSON.parse(event.body);

    if (!icalUrl) {
      return respond(400, { error: 'iCal URL is required' });
    }

    const CF_API_TOKEN = process.env.CF_API_TOKEN;
    const CF_ACCOUNT_ID = process.env.CF_ACCOUNT_ID;
    const CF_SUBDOMAIN = process.env.CF_SUBDOMAIN || 'jordan-goldschmidt';
    const RESEND_API_KEY = process.env.RESEND_API_KEY;
    const FROM_EMAIL = process.env.FROM_EMAIL || 'noreply@resend.dev';

    if (!CF_API_TOKEN || !CF_ACCOUNT_ID) {
      return respond(500, { error: 'Server configuration error: missing Cloudflare credentials' });
    }

    // Generate unique worker name
    const id = generateId();
    const scriptName = `ical-${id}`;

    // Build the worker script
    const workerScript = buildWorkerScript({
      icalUrl,
      calName: calName || 'Filtered Calendar',
      calDescription: calDescription || '',
      ignoreSummary: parsePhrases(ignoreSummary),
      ignoreDescription: parsePhrases(ignoreDescription),
      importEmptySummary: importEmptySummary === 'yes',
      importEmptyDescription: importEmptyDescription === 'yes'
    });

    // Deploy to Cloudflare Workers
    const deployRes = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/workers/scripts/${scriptName}`,
      {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${CF_API_TOKEN}`,
          'Content-Type': 'application/javascript'
        },
        body: workerScript
      }
    );

    const deployData = await deployRes.json();

    if (!deployData.success) {
      console.error('Cloudflare deploy error:', JSON.stringify(deployData.errors));
      return respond(500, { error: 'Failed to deploy filtered calendar. Please try again.' });
    }

    // Enable the workers.dev route
    await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/workers/scripts/${scriptName}/subdomain`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${CF_API_TOKEN}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ enabled: true })
      }
    );

    const filteredUrl = `https://${scriptName}.${CF_SUBDOMAIN}.workers.dev`;

    // Send email if client provided email and Resend is configured
    if (clientEmail && RESEND_API_KEY) {
      try {
        await sendEmail(RESEND_API_KEY, FROM_EMAIL, clientEmail, calName || 'Filtered Calendar', filteredUrl);
      } catch (emailErr) {
        console.error('Email send failed:', emailErr);
        // Don't fail the deployment just because email failed
      }
    }

    return respond(200, {
      filteredUrl,
      scriptName,
      message: 'Your filtered calendar has been deployed!'
    });
  } catch (err) {
    console.error('Deploy error:', err);
    return respond(500, { error: 'Internal server error' });
  }
}

function generateId() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 8; i++) {
    id += chars[Math.floor(Math.random() * chars.length)];
  }
  return id;
}

function parsePhrases(str) {
  if (!str) return [];
  return str.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
}

function buildWorkerScript({ icalUrl, calName, calDescription, ignoreSummary, ignoreDescription, importEmptySummary, importEmptyDescription }) {
  return `
// =============================================
// iCal Filter Worker
// Auto-generated - edit filter words below
// =============================================

const CONFIG = {
  ICAL_URL: ${JSON.stringify(icalUrl)},
  CAL_NAME: ${JSON.stringify(calName)},
  CAL_DESCRIPTION: ${JSON.stringify(calDescription)},
  IGNORE_SUMMARY: ${JSON.stringify(ignoreSummary)},
  IGNORE_DESCRIPTION: ${JSON.stringify(ignoreDescription)},
  IMPORT_EMPTY_SUMMARY: ${JSON.stringify(importEmptySummary)},
  IMPORT_EMPTY_DESCRIPTION: ${JSON.stringify(importEmptyDescription)}
};

addEventListener('fetch', event => {
  event.respondWith(handleRequest(event.request));
});

async function handleRequest(request) {
  try {
    const res = await fetch(CONFIG.ICAL_URL, {
      headers: { 'User-Agent': 'iCalFilter/1.0' }
    });

    if (!res.ok) {
      return new Response('Failed to fetch source calendar', { status: 502 });
    }

    const icalText = await res.text();
    const filtered = filterICal(icalText);

    return new Response(filtered, {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'attachment; filename="filtered.ics"',
        'Cache-Control': 'public, max-age=300',
        'Access-Control-Allow-Origin': '*'
      }
    });
  } catch (err) {
    return new Response('Error processing calendar: ' + err.message, { status: 500 });
  }
}

function filterICal(icalText) {
  const lines = icalText.split(/\\r?\\n/);
  const headerLines = [];
  const events = [];
  let currentEvent = null;
  let inEvent = false;
  const footerLines = [];
  let pastEvents = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line === 'BEGIN:VEVENT') {
      inEvent = true;
      currentEvent = [line];
      continue;
    }

    if (line === 'END:VEVENT' && inEvent) {
      currentEvent.push(line);
      events.push(currentEvent);
      currentEvent = null;
      inEvent = false;
      pastEvents = true;
      continue;
    }

    if (inEvent) {
      currentEvent.push(line);
    } else if (!pastEvents) {
      headerLines.push(line);
    } else {
      footerLines.push(line);
    }
  }

  // Update calendar name
  const updatedHeader = headerLines.map(line => {
    if (line.startsWith('X-WR-CALNAME:') && CONFIG.CAL_NAME) {
      return 'X-WR-CALNAME:' + CONFIG.CAL_NAME;
    }
    if (line.startsWith('X-WR-CALDESC:') && CONFIG.CAL_DESCRIPTION) {
      return 'X-WR-CALDESC:' + CONFIG.CAL_DESCRIPTION;
    }
    return line;
  });

  // Filter events
  const kept = events.filter(eventLines => {
    const fullText = eventLines.join('\\n');
    const summary = extractField(fullText, 'SUMMARY');
    const description = extractField(fullText, 'DESCRIPTION');

    // Check empty summary
    if (!CONFIG.IMPORT_EMPTY_SUMMARY && !summary) return false;

    // Check empty description  
    if (!CONFIG.IMPORT_EMPTY_DESCRIPTION && !description) return false;

    // Check ignore phrases in summary
    if (summary && CONFIG.IGNORE_SUMMARY.length > 0) {
      const lower = summary.toLowerCase();
      for (const phrase of CONFIG.IGNORE_SUMMARY) {
        if (lower.includes(phrase)) return false;
      }
    }

    // Check ignore phrases in description
    if (description && CONFIG.IGNORE_DESCRIPTION.length > 0) {
      const lower = description.toLowerCase();
      for (const phrase of CONFIG.IGNORE_DESCRIPTION) {
        if (lower.includes(phrase)) return false;
      }
    }

    return true;
  });

  const result = [
    ...updatedHeader,
    ...kept.flat(),
    ...footerLines
  ];

  return result.join('\\r\\n');
}

function extractField(text, fieldName) {
  const regex = new RegExp('^' + fieldName + '[;:](.*)$', 'im');
  const match = text.match(regex);
  if (!match) return '';
  let value = match[1];
  // Handle folded lines (continuation lines starting with space/tab)
  const lines = text.split(/\\r?\\n/);
  let capture = false;
  let full = '';
  for (const line of lines) {
    if (line.match(new RegExp('^' + fieldName + '[;:]'))) {
      capture = true;
      full = line.substring(line.indexOf(':') + 1);
    } else if (capture && (line.startsWith(' ') || line.startsWith('\\t'))) {
      full += line.substring(1);
    } else if (capture) {
      break;
    }
  }
  return full;
}
`.trim();
}

async function sendEmail(apiKey, from, to, calendarName, filteredUrl) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: `Your Filtered Calendar is Ready: ${calendarName}`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
          <h1 style="color: #1a2b3c; font-size: 22px;">Your Filtered Calendar is Ready! ✅</h1>
          <p style="color: #4a5568; font-size: 15px; line-height: 1.6;">
            Your filtered calendar <strong>${calendarName}</strong> has been created. 
            Subscribe to the URL below in your calendar app:
          </p>
          <div style="background: #f7f9fb; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0; word-break: break-all;">
            <a href="${filteredUrl}" style="color: #3dbdb4; font-size: 14px; font-family: monospace;">${filteredUrl}</a>
          </div>
          <h3 style="color: #2d3748; font-size: 15px; margin-top: 28px;">How to subscribe:</h3>
          <ul style="color: #4a5568; font-size: 14px; line-height: 2;">
            <li><strong>Google Calendar:</strong> Settings → Add calendar → From URL → paste the link</li>
            <li><strong>Apple Calendar:</strong> File → New Calendar Subscription → paste the link</li>
            <li><strong>Outlook:</strong> Add calendar → Subscribe from web → paste the link</li>
          </ul>
          <p style="color: #a0aec0; font-size: 12px; margin-top: 32px;">This calendar updates automatically. No further action needed.</p>
        </div>
      `
    })
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Email failed: ${err}`);
  }
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  };
}

function respond(status, body) {
  return {
    statusCode: status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders() },
    body: JSON.stringify(body)
  };
}
