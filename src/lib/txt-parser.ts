export interface ParsedAccountItem {
  username: string;
  password: string;
  notes: string;
}

export interface TxtParseResult {
  accounts: ParsedAccountItem[];
  skippedLines: number;
  warnings: string[];
}

const MAX_TXT_BYTES = 2 * 1024 * 1024; // 2 MB limit
const MAX_ACCOUNTS_PER_BATCH = 5000;

/**
 * Safely parses plain-text account files WITHOUT ever evaluating or executing code.
 * Supports:
 * 1. Prompt's exact format:
 *    1. Username : PalePale
 *       Password : Orangsugeh
 *       Catatan  : optional
 *
 * 2. Variants:
 *    Username: foo / Email: foo
 *    Password: bar
 *
 * 3. Single-line delimited formats:
 *    username:password
 *    username|password
 *    username;password
 */
export function parseAccountsTxt(rawContent: string): TxtParseResult {
  if (Buffer.byteLength(rawContent, "utf8") > MAX_TXT_BYTES) {
    throw new Error("Ukuran file TXT maksimal 2 MB.");
  }

  // Strip null bytes & normalize CRLF
  const sanitized = rawContent.replace(/\0/g, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = sanitized.split("\n");

  const accounts: ParsedAccountItem[] = [];
  const warnings: string[] = [];
  let skippedLines = 0;

  let currentUser = "";
  let currentPass = "";
  let currentNotes = "";

  const flushCurrent = () => {
    if (currentUser && currentPass) {
      accounts.push({
        username: currentUser.trim(),
        password: currentPass.trim(),
        notes: currentNotes.trim(),
      });
    } else if (currentUser && !currentPass) {
      warnings.push(`Username "${currentUser}" dilewati karena Password kosong.`);
      skippedLines++;
    }
    currentUser = "";
    currentPass = "";
    currentNotes = "";
  };

  const userFieldRegex = /^\s*(?:\d+[\.\)\-]\s*)?(?:username|user|email|akun)\s*[:=]\s*(.+)$/i;
  const passFieldRegex = /^\s*(?:\d+[\.\)\-]\s*)?(?:password|pass|pw|sandi)\s*[:=]\s*(.+)$/i;
  const noteFieldRegex = /^\s*(?:\d+[\.\)\-]\s*)?(?:catatan|note|notes|info|pin|2fa)\s*[:=]\s*(.+)$/i;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line) {
      // Blank line separates entries if we already have user+pass
      if (currentUser && currentPass) {
        flushCurrent();
      }
      continue;
    }

    const userMatch = line.match(userFieldRegex);
    if (userMatch) {
      if (currentUser) {
        flushCurrent();
      }
      currentUser = userMatch[1].trim();
      continue;
    }

    const passMatch = line.match(passFieldRegex);
    if (passMatch) {
      currentPass = passMatch[1].trim();
      // If we already got both, wait for optional note or next blank/user line
      continue;
    }

    const noteMatch = line.match(noteFieldRegex);
    if (noteMatch) {
      currentNotes = currentNotes ? `${currentNotes}; ${noteMatch[1].trim()}` : noteMatch[1].trim();
      continue;
    }

    // Fallback single-line `user:pass` or `user|pass` or `user;pass` (only when not inside multi-line pair)
    if (!currentUser) {
      const cleaned = line.replace(/^\d+[\.\)\-]\s*/, "");
      const sepMatch = cleaned.match(/^([^\s|:;]+)\s*[\|:;]\s*([^\s|:;]+)(?:\s*[\|:;]\s*(.+))?$/);
      if (sepMatch) {
        accounts.push({
          username: sepMatch[1].trim(),
          password: sepMatch[2].trim(),
          notes: (sepMatch[3] || "").trim(),
        });
        continue;
      }
    }

    skippedLines++;
  }

  flushCurrent();

  if (accounts.length > MAX_ACCOUNTS_PER_BATCH) {
    throw new Error(`Maksimal ${MAX_ACCOUNTS_PER_BATCH} akun per sekali unggah.`);
  }

  return { accounts, skippedLines, warnings };
}
