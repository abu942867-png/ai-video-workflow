/** Pure token lookup shared by CLI and Remotion. Never evaluate a project TS file to search it. */
const normalize = (s) => s.normalize("NFKC")
  .replace(/[\s，,。！？!?；;：:、"'“”‘’（）()【】\[\]《》<>—\-~·…]/g, "")
  .replace(/(?<!\d)\.|\.(?!\d)/g, "").toLowerCase();

function numberIndex(source, tokenAt = []) {
  const units = {十:10, 百:100, 千:1000};
  const digit = (ch) => "零一二三四五六七八九".indexOf(ch === "两" ? "二" : ch === "〇" ? "零" : ch);
  let text = "";
  const starts = [], ends = [];
  function add(value, a, b=a) {
    text += value;
    for (let j=0; j<value.length; j++) {
      starts.push(tokenAt[a]);
      ends.push(tokenAt[b]);
    }
  }
  for (const match of source.matchAll(/[零〇一二两三四五六七八九十百千]+|[\s\S]/g)) {
    const word = match[0];
    if (!/[十百千]/.test(word)) {
      for (let j=0; j<word.length; j++) {
        const d = digit(word[j]);
        add(d < 0 ? word[j] : String(d), match.index+j);
      }
      continue;
    }
    let total=0, carry, previousUnit=10000, valid=true;
    for (const ch of word) {
      if (units[ch]) {
        if (units[ch]>=previousUnit) valid=false;
        total += (carry ?? 1)*units[ch];
        previousUnit=units[ch];
        carry=undefined;
      } else {
        if (carry) valid=false;
        carry=digit(ch);
      }
    }
    // 三百五 may mean 350 in speech. Avoid guessing an implicit trailing unit.
    if (previousUnit>=100 && carry && !/[零〇]/.test(word)) valid=false;
    add(valid ? String(total+(carry ?? 0)) : word, match.index, match.index+word.length-1);
  }
  return {text,starts,ends};
}

export function findMatchesInTokens(tokens, phrase) {
  const query = normalize(phrase);
  if (!query) return [];
  let source = "";
  const tokenAt = [];
  tokens.forEach((token, index) => {
    const text = normalize(token.t);
    source += text;
    for (let j=0; j<text.length; j++) tokenAt.push(index);
  });
  const hits = new Map();
  function collect(text, needle, starts, ends) {
    for (let at=text.indexOf(needle); at!==-1; at=text.indexOf(needle,at+1)) {
      const last=at+needle.length-1;
      // Some transcripts split "128" as ["12","8"]. An exact standalone ASR token is a
      // legitimate legacy cue. Never invent a shorter match inside the same token.
      const a=starts[at], b=ends[last];
      const tokenHit = a === b && normalize(tokens[a].t) === query;
      if (!tokenHit && ((/^\d/.test(needle) && /[\d.]/.test(text[at-1] ?? "")) ||
          (/\d$/.test(needle) && /[\d.]/.test(text[last+1] ?? "")))) continue;
      hits.set(a+":"+b,{first:tokens[a], last:tokens[b]});
    }
  }
  collect(source, query, tokenAt, tokenAt);
  if (/[0-9零〇一二两三四五六七八九十百千]/.test(query)) {
    const numbers = numberIndex(source, tokenAt);
    collect(numbers.text,numberIndex(query).text,numbers.starts,numbers.ends);
  }
  return [...hits.values()].sort((a,b)=>a.first.sf-b.first.sf || a.last.ef-b.last.ef);
}
