// An amount in dinars written in French words, as on a receipt:
// 1 250 000 -> "un million deux cent cinquante mille dinars algériens".

const UNITS = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix",
  "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf"];
const TENS = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante", "soixante", "quatre-vingt", "quatre-vingt"];

/** 0 to 99. */
function belowHundred(n: number, last = true): string {
  if (n < 20) return UNITS[n];
  const ten = Math.floor(n / 10);
  let unit = n % 10;
  if (ten === 7 || ten === 9) unit += 10; // soixante-dix, quatre-vingt-dix…
  const base = TENS[ten];
  if (unit === 0) return ten === 8 && last ? "quatre-vingts" : base;
  if (n % 10 === 1 && ten !== 8 && ten !== 9) return `${base} et ${ten === 7 ? "onze" : "un"}`;
  return `${base}-${UNITS[unit]}`;
}

/** 0 to 999; "cents" takes an s only at the end of the number. */
function belowThousand(n: number, last: boolean): string {
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const head = hundred === 0 ? "" : hundred === 1 ? "cent" : `${UNITS[hundred]} cent${rest === 0 && last ? "s" : ""}`;
  return [head, rest ? belowHundred(rest, last) : ""].filter(Boolean).join(" ");
}

/** A whole number in French words (up to 999 milliards). */
export function numberInWords(value: number): string {
  const n = Math.floor(Math.abs(value));
  if (n === 0) return "zéro";
  const parts: string[] = [];
  const scales: Array<[number, string]> = [[1e9, "milliard"], [1e6, "million"]];
  let rest = n;
  for (const [size, name] of scales) {
    const count = Math.floor(rest / size);
    if (count) parts.push(`${belowThousand(count, true)} ${name}${count > 1 ? "s" : ""}`);
    rest %= size;
  }
  const thousands = Math.floor(rest / 1000);
  if (thousands) parts.push(thousands === 1 ? "mille" : `${belowThousand(thousands, false)} mille`);
  rest %= 1000;
  if (rest) parts.push(belowThousand(rest, true));
  return parts.join(" ");
}

/** "22 000 000 DA" -> "vingt-deux millions de dinars algériens"; undefined when there is no amount. */
export function amountInWords(amount: string): string | undefined {
  const digits = amount.replace(/\D/g, "");
  if (!digits) return undefined;
  const n = Number(digits);
  const words = numberInWords(n);
  // "un million de dinars", but "un million deux cent mille dinars".
  const of = n % 1e6 === 0 ? "de " : "";
  return `${words} ${of}dinar${n > 1 ? "s" : ""} algérien${n > 1 ? "s" : ""}`;
}
